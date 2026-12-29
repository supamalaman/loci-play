"use strict";
// The Invasion's fight (claude-invasion-event-spec IV1; numbers in bosses/boss-data.js `bosses.cosmos`).
// Pocket Planet: Cosmos shrinks one fighter to a marble and keeps them out of the battle for two rounds. The held fighter waits
// the way a late arrival waits (notArrived + defeated + arrivesRound, engine/turns.js), so every reader already leaves them alone;
// u.pocketed = { by, was } is what tells the two apart. They come back beside him, or the moment he falls, or when one hard hit
// startles him. He never takes the last fighter standing on a side, and holds one at a time.
// The allies' own rules are here too: Supernova's first hit, young Malaman's spill, shield and step (their rows: content.js).
// A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).invasion = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { bossRules, dist, log } = H;
    const FOE = "cosmos", STAR = "supernova", BOY = "malaman_teen", ID = (k) => `boss_${FOE}_${k}`;
    const row = () => bossRules?.data?.bosses?.[FOE];
    const up = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
    const all = (s) => Object.values(s.actors || {});
    const able = (s, u) => up(u) && !((u.standDownUntil || 0) >= s.round) && !((u.states?.incapacitated?.count ?? 0) >= 1);   // still in it: checkOutcome counts a side whose people have all stood down or been subdued as beaten

    const Invasion = {
      is: (u) => !!u && u.boss === FOE,
      cosmos: (s) => all(s).find(Invasion.is) || null,
      held: (s) => all(s).find((u) => u.pocketed) || null,
      // Who he may take: a fighter, never a summon; nobody while his hand is full, and never the last one standing on a side.
      canTake: (s, u) => up(u) && !u.summon && !Invasion.is(u) && !Invasion.held(s) && all(s).some((o) => o.id !== u.id && o.side === u.side && !o.summon && able(s, o)),

      // The open tile nearest him, then nearest where they stood.
      spot(s, u) {
        const c = Invasion.cosmos(s), from = c || u, found = [];
        for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) {
          if (!H.inside(s, x, y) || H.tileAt(s, x, y).blocksMove || H.actorAt(s, x, y) || H.unitAt?.(s, x, y)) continue;
          found.push([x, y, dist(s, from.x, from.y, x, y), dist(s, u.x, u.y, x, y)]);
        }
        found.sort((p, q) => p[2] - q[2] || p[3] - q[3] || p[1] - q[1] || p[0] - q[0]);
        return found[0] || null;
      },
      take(s, by, u) {
        const turns = row().pocket.rounds;
        H.breakHoldsApart?.(s, u);
        u.pocketed = { by: by.id, was: [u.x, u.y] };
        u.notArrived = true; u.defeated = true; u.arrivesRound = s.round + turns; u.tempo = 0;
        log(s, { kind: "effect", actor: by.id, target: u.id, tiles: [[u.x, u.y]], text: `${u.name} shrinks to a marble between ${by.name}'s fingers, out of the fight until round ${u.arrivesRound}.`, why: [`One hit of ${row().pocket.startle} or more makes him drop it.`] });
      },
      free(s, u, why) {
        const at = Invasion.spot(s, u); if (!at) return false;   // no open tile: they wait, and the next blow or round asks again
        [u.x, u.y] = at; u.notArrived = false; u.defeated = false; u.arrivesRound = null; u.pocketed = null;
        log(s, { kind: "effect", target: u.id, tiles: [[u.x, u.y]], text: `${why} ${u.name} is back in the fight.` });
        return true;
      },

      // resolve.js: after his ultimate lands.
      after(s, a, inst) {
        if (a?.character === BOY && inst.ability === "energyBlast") return Invasion.spill(s, a, inst);
        if (!Invasion.is(a) || !up(a)) return;
        if (inst.ability === ID("thrownRock")) return Invasion.drift(s, a, inst);
        if (inst.ability !== ID("pocketPlanet")) return;
        // Only somebody still standing in the line: a dodge out of it is a real escape.
        const struck = (t) => !!t && H.footprint(t).some(([x, y]) => (inst.tiles || []).some((q) => q[0] === x && q[1] === y));
        const u = (inst.targets || []).map((id) => s.actors[id]).find((t) => struck(t) && Invasion.canTake(s, t));
        if (u) Invasion.take(s, a, u);
      },
      // After Thrown Rock he drifts one open tile further from the one he threw at.
      drift(s, a, inst) {
        const from = s.actors[inst.targets?.[0]]; if (!from || !up(a)) return;
        const here = dist(s, a.x, a.y, from.x, from.y), open = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => [a.x + dx, a.y + dy])
          .filter(([x, y]) => H.inside(s, x, y) && !H.tileAt(s, x, y).blocksMove && !H.actorAt(s, x, y) && !H.unitAt?.(s, x, y) && !H.barrierAt?.(s, x, y) && dist(s, x, y, from.x, from.y) > here);
        if (!open.length || a.status?.grappled || a.status?.rooted) return;
        const [x, y] = open.sort((p, q) => Math.abs(p[1] - (s.arena.h - 1) / 2) - Math.abs(q[1] - (s.arena.h - 1) / 2))[0];
        const from0 = [a.x, a.y]; a.x = x; a.y = y; H.breakHoldsApart?.(s, a);
        log(s, { kind: "effect", actor: a.id, tiles: [[x, y]], text: `${a.name} drifts back a tile.` });
        H.applyEntryEffects?.(s, a, a, x, y, "enters", from0);
      },
      // damage.js: one hard hit on him while he holds somebody. Read by settle, between blows.
      struck(s, u, dealt) { if (Invasion.is(u) && !s.preview && dealt >= row().pocket.startle && Invasion.held(s)) s.invasionStartled = true; },
      // actions.js, turns.js and checkOutcome (true-forms.js): between blows, before the outcome is read.
      settle(s) {
        const u = Invasion.held(s), c = Invasion.cosmos(s), startled = s.invasionStartled;
        delete s.invasionStartled;
        if (!u) return;
        if (!up(c) || c.status?.sealedBeast) Invasion.free(s, u, "The marble rolls out of his hand and breaks.");
        else if (!all(s).some((o) => o.side === u.side && !o.summon && able(s, o))) Invasion.free(s, u, "With nobody left to face, he lets the marble fall.");   // else the battle would end while they are still in it
        else if (startled) Invasion.free(s, u, `${c.name} is startled, and drops the marble.`);
      },
      // ── the two allies ──
      // Supernova finds out he can't be marked: the first hit on him each battle takes nothing.
      unmarked(s, u) { if (u?.character !== STAR || u.unmarkedSpent) return false; u.unmarkedSpent = true; return true; },
      // Energy Blast: what it was aimed at takes the blow, and everyone beside them a smaller one, friends too.
      spill(s, a, inst) {
        const t = s.actors[inst.targets?.[0]], amount = H.ab("energyBlast").spill; if (!t) return;
        for (const u of all(s)) if (up(u) && u.id !== t.id && u.id !== a.id && dist(s, t.x, t.y, u.x, u.y) === 1)
          H.hit(s, a, u, { name: "Energy Blast", ability: "energyBlast", damageType: inst.damageType || "citrinitas" }, amount, ["The light spills past whatever he aims at."]);
      },
      stepTiles(s, a) {
        const out = [], O = globalThis.ConceptCombatOrgonite || (typeof module === "object" && module.exports ? require("../orgonite/orgonite.js") : null);
        for (let y = a.y - 2; y <= a.y + 2; y++) for (let x = a.x - 2; x <= a.x + 2; x++)
          if (H.inside(s, x, y) && dist(s, a.x, a.y, x, y) > 0 && dist(s, a.x, a.y, x, y) <= 2 && !H.tileAt(s, x, y).blocksMove && !H.actorAt(s, x, y) && !H.unitAt?.(s, x, y) && !H.barrierAt?.(s, x, y) && !O?.teleportBlocked(s, [a.x, a.y], [x, y])) out.push([x, y]);
        return out;
      },
      // resolve.js `invasion`: his shield and his step.
      resolve(s, a, inst) {
        if (inst.ability === "energyShield") {
          const protection = H.ab("energyShield").protection;
          if ((a.status.ward?.protection || 0) < protection) a.status.ward = { label: "Energy Shield", owner: a.id, protection, expiresAt: a.ownerTurns + 1 };
          log(s, { kind: "effect", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name} holds the light still: a ward of ${protection} until his next turn.` });
          return;
        }
        const [x, y] = inst.aim || inst.tiles?.[0] || [], from = [a.x, a.y];
        if (!Invasion.stepTiles(s, a).some((p) => p[0] === x && p[1] === y)) { log(s, { kind: "effect", actor: a.id, text: `${a.name} has nowhere to step.` }); return; }
        a.x = x; a.y = y; H.breakHoldsApart?.(s, a);
        s.barriers.push({ id: `b${++s.seq}`, owner: a.id, x: from[0], y: from[1], protection: 0, duration: 1, expiresAt: a.ownerTurns + 1, concept: "smoke", blocksSight: true });
        log(s, { kind: "effect", actor: a.id, tiles: [from, [x, y]], text: `${a.name} is gone in a puff of smoke, and back ${dist(s, from[0], from[1], x, y)} away.` });
        H.applyEntryEffects?.(s, a, a, x, y, "enters", from);
      },
      // The Big One goes off as soon as it is charged, with the thief in the line and no friend. And
      // Supernova shoves the thief away whenever he is close enough, once a turn; the scorer, which prices only damage, almost never would.
      starAction(s, a) {
        const foe = all(s).find((u) => up(u) && Invasion.is(u)); if (!foe) return null;
        if (a.ultimateCharge >= s.rules.ultimateChargeMax && (a.learned || []).includes("theBigOne")) {
          const act = { type: "ability", actor: a.id, ability: "theBigOne", target: [foe.x, foe.y], announce: true }, p = H.preview(s, act);
          if (p.ok && p.deltas.some((d) => d.id === foe.id && d.lf > 0) && !p.deltas.some((d) => d.id !== a.id && d.lf > 0 && s.actors[d.id]?.side === a.side)) return act;
        }
        if (a.stopTurn === a.ownerTurns) return null;
        for (const u of [foe]) if (dist(s, a.x, a.y, u.x, u.y) <= 2) {
          const act = { type: "ability", actor: a.id, ability: "stopRightThere", target: [u.x, u.y] };
          if (H.preview(s, act).ok) { a.stopTurn = a.ownerTurns; return act; }
        }
        return null;
      },
      // The scorer prices the blast. The step gets him out of reach, once a turn; the shield goes up when he is hurt.
      boyAction(s, a) {
        a.aiAbilities = [...(a.abilities || []), ...(a.learned || [])].filter((id) => id !== "energyShield" && id !== "smokeStep");
        const foes = all(s).filter((u) => up(u) && u.side !== a.side && u.side !== "civilian" && u.side !== "bystander"), near = (x, y) => Math.min(99, ...foes.map((u) => dist(s, x, y, u.x, u.y)));
        const go = (ability, target) => { const act = { type: "ability", actor: a.id, ability, target }; return H.preview(s, act).ok ? act : null; };
        if (near(a.x, a.y) === 1 && a.smokeTurn !== a.ownerTurns) {
          const to = Invasion.stepTiles(s, a).filter(([x, y]) => near(x, y) > 1).sort((p, q) => near(...q) - near(...p) || p[1] - q[1] || p[0] - q[0])[0], act = to && go("smokeStep", to);
          if (act) { a.smokeTurn = a.ownerTurns; return act; }
        }
        return a.lf < a.maxLF * 0.6 && !(a.status.ward?.protection > 0) && near(a.x, a.y) <= 5 ? go("energyShield", [a.x, a.y]) : null;
      },
      // ai.js: the marble is chosen here, never by the scorer, which sees only its small damage. He takes whoever has hurt him
      // most, once he is hurt himself; the rock and the rings are priced as damage.
      aiAction(s, a) {
        if (a?.character === BOY && up(a)) return Invasion.boyAction(s, a);
        if (a?.character === STAR && up(a)) return Invasion.starAction(s, a);
        if (!Invasion.is(a) || !up(a)) return null;
        a.aiAbilities = (a.bossAbilityIds || []).filter((id) => id !== ID("pocketPlanet"));
        const P = row().pocket;
        if (a.lf > a.maxLF * P.below || a.ultimateCharge < s.rules.ultimateChargeMax) return null;
        const hurt = {}; for (const e of s.log) if (e.kind === "damage" && e.target === a.id && e.amount > 0) hurt[e.actor] = (hurt[e.actor] || 0) + e.amount;
        const foes = all(s).filter((u) => u.side !== a.side && Invasion.canTake(s, u)).sort((p, q) => (hurt[q.id] || 0) - (hurt[p.id] || 0) || (p.id < q.id ? -1 : 1));
        for (const u of foes) { const act = { type: "ability", actor: a.id, ability: ID("pocketPlanet"), target: [u.x, u.y], announce: true }; if (H.preview(s, act).ok) return act; }
        return null;
      },
      // turns.js round start, before late arrivals are let in: the return tile is chosen here, never the old one if somebody stands there.
      roundStart(s) { const u = Invasion.held(s); if (u && u.arrivesRound <= s.round) { if (!Invasion.free(s, u, "The marble cracks open.")) u.arrivesRound = s.round + 1; } },
    };
    return { Invasion };
  })();
});
