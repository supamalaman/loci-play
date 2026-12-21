"use strict";
// Gaia's five moves do what their words say (R-20261214-19; loop 1a2768937a3). engine.js installs every boss move as
// "damage" or "guard", so what a move does beyond that is matched here by its id, for whoever casts it (the Student
// learns a boss's move by seeing it). The words are in bosses/boss-data.js. Installed by engine.js with H.
//
//   aim(s, a, m, tx, ty)   → a target for the moves that are not aimed at a foe, or null for the ordinary rules
//   resolve(s, a, inst)    → true when the move was resolved here; the three that strike note what stood and let the blow land
//   after(s, a, inst)      → what the ground does once that blow has landed
//   aiAction(s, a)         → Verdance and Spring Rise for her own turn; the ordinary scorer prices a move by its damage
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).gaiaMoves = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { log, key, inside, dist, tileAt, actorAt, barrierAt } = H;
    const M = (k) => `boss_gaia_${k}`, rows = () => ({ ...H.bossRules?.data?.bosses?.gaia?.abilities, ...H.bossRules?.data?.bosses?.gaia?.enragedUnlocks });
    const live = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
    const tags = (s, x, y) => tileAt(s, x, y).tags || [];
    const all = (s, ok) => { const out = []; for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) if (ok(x, y)) out.push([x, y]); return out; };
    const BROKEN = ["stump", "log", "ashes"], VERDANCE = { heal: 8, duration: 4 };
    const soilNear = (s, a) => all(s, (x, y) => dist(s, a.x, a.y, x, y) <= rows().verdance.area.radius && tags(s, x, y).includes("soil") && !tileAt(s, x, y).blocksMove && (H.patchAt(s, x, y)?.stage || 0) < 3);
    const creatures = (s, a) => [a, ...Object.values(s.actors).filter((u) => live(u) && u.side === "wild" && u.id !== a.id), ...(s.wild || []).filter((m) => m.form === "unit" && m.lf > 0)]
      .filter((u) => H.footprint(u).some(([x, y]) => dist(s, a.x, a.y, x, y) <= rows().verdance.area.radius) && u.lf < u.maxLF);
    // A bridge, a deck, a wall top or a berm: the quake runs under it.
    const onStructure = (s, x, y) => barrierAt(s, x, y)?.concept === "berm" || ["=", "b"].includes(s.arena.map[y]?.[x]) || tags(s, x, y).some((t) => t === "bridge" || t === "structure");
    const world = (s) => H.wildSnapshot(s);
    function keep(s, a, r) { H.saveWildWorld(s, r.world); for (const ev of r.events) log(s, { kind: ev.kind, actor: a.id, tiles: ev.at ? [ev.at] : [], text: ev.text }); }

    const quake = H.C.abilities[M("tectonic")]; if (quake) quake.flatAnnounce = true;   // 22 is 22: saying so first is the rule here, so it earns no bonus

    const GaiaMoves = {
      announces: (ability) => ability === M("tectonic"),
      aim(s, a, m, tx, ty) {
        if (m.ability === M("tectonic")) {
          const tiles = all(s, (x, y) => !H.coversTile(a, x, y) && !onStructure(s, x, y)), on = new Set(tiles.map((t) => key(...t)));   // a structure is left out, so a step onto one shows as safe
          return { ok: true, tiles, targets: Object.values(s.actors).filter((u) => live(u) && u.side !== a.side && H.footprint(u).some((t) => on.has(key(...t)))).map((u) => u.id) };
        }
        if (m.ability !== M("springRise")) return null;
        const fail = (error) => ({ ok: false, error }), range = rows().springRise.range;
        if (tx == null || !inside(s, tx, ty)) return fail("Choose a tile for the water to rise from.");
        if (dist(s, a.x, a.y, tx, ty) > range) return fail(`Out of range (${range}).`);
        if (tileAt(s, tx, ty).blocksMove || H.unitAt(s, tx, ty) || barrierAt(s, tx, ty)) return fail("Water rises from open ground with nobody on it.");
        const r = H.wildRules?.startFlood?.(world(s), [tx, ty], "water rises from the ground");
        return !r || r.error ? fail(r?.error || "No water can rise here.") : { ok: true, tiles: [[tx, ty]], targets: [] };
      },
      resolve(s, a, inst) {
        if (!inst) return null;
        if (inst.ability === M("verdance")) {
          const tiles = soilNear(s, a), hurt = creatures(s, a);
          for (const [x, y] of tiles) { const p = H.patchAt(s, x, y); if (p) H.setPatchStage(s, p, p.stage + 1); else H.createSuccessionPatch(s, a, x, y, { name: "Verdance", duration: VERDANCE.duration, quiet: true }); }
          for (const u of hurt) { const n = Math.min(VERDANCE.heal, u.maxLF - u.lf); u.lf += n; log(s, { kind: "heal", actor: a.id, target: u.id, tiles: [[u.x, u.y]], text: `${u.name} heals ${n} LF in the new growth.` }); }
          (a.gaiaMoves ||= {}).verdance = a.ownerTurns;
          log(s, { kind: "succession", actor: a.id, tiles, text: `${a.name} calls Verdance: ${tiles.length} soil tile${tiles.length === 1 ? "" : "s"} advance one stage.`, why: ["Bare soil becomes ground cover, then established growth, then a mature patch that heals her side."] });
          return true;
        }
        if (inst.ability === M("earthenEmbrace")) {
          const was = actorAt(s, ...inst.aim); if (was) inst.gaia = { was: was.id }; return null;
        }
        if (inst.ability === M("springRise")) {
          const r = H.wildRules.startFlood(world(s), inst.aim, "water rises from the ground");
          if (r.error) log(s, { kind: "miss", actor: a.id, tiles: [inst.aim], text: r.error }); else keep(s, a, r);
          return true;
        }
        if (inst.ability === M("tectonic")) { Object.assign(inst, { tiles: inst.tiles.filter(([x, y]) => !onStructure(s, x, y)), holdCliffs: true, gaia: {} }); return null; }   // every face goes at once in after(), so the blow itself does not crack them
        if (inst.ability === M("reclamation")) {
          const R = rows().reclamation.area.radius, near = (x, y) => dist(s, a.x, a.y, x, y) <= R;
          const broken = (o) => BROKEN.includes(o.type);
          const waste = all(s, (x, y) => near(x, y) && (["*", "r"].includes(s.arena.map[y][x]) || (s.arena.objects || []).some((o) => o.x === x && o.y === y && broken(o))));
          const shade = H.vegetation?.shadeTiles(H.moduleArena(s.arena)) || new Set();
          const taken = waste.filter(([x, y]) => !shade.has(key(x, y)) && (H.patchAt(s, x, y)?.stage || 0) < 2);
          Object.assign(inst, { tiles: inst.tiles.filter(([x, y]) => !H.coversTile(a, x, y)), gaia: { taken } }); return null;   // everyone else: as the Wounded Ground she is two tiles wide, and the area leaves out only her first
        }
        return null;
      },
      after(s, a, inst) {
        if (!inst?.gaia) return;
        if (inst.ability === M("earthenEmbrace")) {
          const was = s.actors[inst.gaia.was], body = live(was) && H.coversTile(was, ...inst.aim) ? H.footprint(was) : [];
          // A tile is already shut only if nobody could step onto it: deep water can be swum, whoever stands in water may climb out onto
          // any tile (engine.js paths, escapingWater), fog or a fold can be walked through, and any wall not marked permanent (smoke, a panel, an older berm) may be gone by the target's own turn. The berm goes first in the list, because barrierAt reads the first on a tile.
          const beside = all(s, (x, y) => body.some(([bx, by]) => Math.max(Math.abs(x - bx), Math.abs(y - by)) === 1)), wading = body.some(([x, y]) => H.waterAt(s, x, y)), wall = (b) => b && !b.passable && b.permanent;
          const filled = [...new Set(beside.map(([x, y]) => H.unitAt(s, x, y)).filter((u) => u && u.id !== was.id).map((u) => u.name))];
          const ring = beside.filter(([x, y]) => (!tileAt(s, x, y).blocksMove || H.waterAt(s, x, y) || wading) && !H.unitAt(s, x, y) && !wall(barrierAt(s, x, y)));
          for (const [x, y] of ring) s.barriers.unshift({ id: "b" + (++s.seq), owner: a.id, x, y, concept: "berm", protection: 0, duration: 1, expiresAt: a.ownerTurns + 1, passable: false, blocksMove: true, blocksRoute: true, blocksSight: true, coverFraction: 0, heightDelta: 1 });
          if (ring.length) log(s, { kind: "effect", actor: a.id, target: was.id, tiles: ring, text: `The ground closes around ${was.name}: ${ring.length} ${ring.length === 1 ? "berm rises and leaves" : "berms rise and leave"} no gap${filled.length ? ` but where ${filled.join(" and ")} stand${filled.length === 1 ? "s" : ""}` : ""}.`, why: ["The berms block movement, routes and sight until her next turn; field deliveries pass over them."] });
          return;
        }
        if (inst.ability === M("tectonic")) {
          if (H.planViewActive(s)) { log(s, { kind: "terrain", actor: a.id, text: "Plan View holds every cliff: no rock slides." }); return; }
          for (const c of H.structures.cliffTiles(H.moduleArena(s.arena))) {
            const now = H.structures.cliffInfo(H.moduleArena(s.arena), c.x, c.y);   // an earlier slide may have taken or cracked this face
            if (!now || H.coversTile(a, c.x, c.y)) continue;
            const r = H.structures.groundImpact(H.moduleArena(s.arena), [[c.x, c.y]], now.integrity, { from: [a.x, a.y] });
            s.arena = H.engineArena(r.arena); H.applyTerrainEvents(s, a, r.events.filter((ev) => !(ev.kind === "cliffDamage" || (ev.kind === "note" && /cracked by/.test(ev.text))) && !(ev.at && H.coversTile(a, ...ev.at))));
          }
          return;
        }
        if (inst.ability === M("reclamation")) {
          const R = rows().reclamation.area.radius, near = (x, y) => dist(s, a.x, a.y, x, y) <= R, taken = inst.gaia.taken;
          const broken = (o) => BROKEN.includes(o.type);
          const on = new Set(taken.map((t) => key(...t)));
          s.arena.objects = (s.arena.objects || []).filter((o) => !(broken(o) && on.has(key(o.x, o.y))));
          for (const [x, y] of taken) if (["*", "r"].includes(s.arena.map[y][x])) s.arena.map[y] = s.arena.map[y].slice(0, x) + "," + s.arena.map[y].slice(x + 1);
          if (taken.length && H.wildRules?.overgrow) keep(s, a, H.wildRules.overgrow(world(s), taken, "Gaia reclaims the broken ground"));
          const caught = Object.values(s.actors).filter((u) => live(u) && u.id !== a.id && H.footprint(u).some(([x, y]) => near(x, y) && H.fieldAt(s, x, y, "creeper")));
          for (const u of caught) H.entangle(u, 1);
          log(s, { kind: "effect", actor: a.id, tiles: taken, text: `${a.name} reclaims ${taken.length} broken tile${taken.length === 1 ? "" : "s"} as creeper${caught.length ? ` and entangles ${caught.map((u) => u.name).join(", ")}` : ""}.`, why: ["Rubble, stumps, logs and ashes within 4 become creeper. Shade and established Succession resist it."] });
          return;
        }
      },
      aiAction(s, a) {
        if (a?.boss !== "gaia" || !live(a)) return null;
        const has = (k) => (a.bossAbilityIds || []).includes(M(k)), go = (k, at) => { const act = { type: "ability", actor: a.id, ability: M(k), target: at }; return H.apply(s, act, { preview: true }).ok ? act : null; };
        a.aiAbilities = (a.bossAbilityIds || []).filter((id) => id !== M("verdance") && id !== M("springRise"));
        if (has("verdance") && a.gaiaMoves?.verdance !== a.ownerTurns && (soilNear(s, a).length || creatures(s, a).length)) { const act = go("verdance", [a.x, a.y]); if (act) return act; }
        if (has("springRise") && H.wildRules?.startFlood) {
          const w = world(s); let best = null;
          for (const [x, y] of all(s, (px, py) => dist(s, a.x, a.y, px, py) <= rows().springRise.range && !tileAt(s, px, py).blocksMove && !H.unitAt(s, px, py))) {
            const hit = H.wildRules.floodPath(w, { x, y }).map(([px, py]) => actorAt(s, px, py)).filter(live);
            const v = hit.reduce((n, u) => n + (u.id === a.id || (u.side === a.side && a.side !== "wild") ? -2 : 1), 0);
            if (v > 0 && (!best || v > best.v)) best = { v, at: [x, y] };
          }
          const act = best && go("springRise", best.at); if (act) return act;
        }
        return null;
      },
    };
    return { GaiaMoves };
  })();
});
