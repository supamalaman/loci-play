"use strict";
// The Dragon's moves do what their words say (loop 1a2769d1146, R-20261214-19). engine.js installs every boss move as
// "damage" or "guard", so what a move does beyond that is matched here by its id. The words are in bosses/boss-data.js.
// Installed by engine.js with H.
//
//   announces(ability)   → true for the honestly announced inferno
//   aim(s, a, m, tx, ty) → a refusal for a re-warded territory or a winged dive with nothing in reach, else null
//   resolve(s, a, inst)  → true when the ward, the wings or the dive resolved here; fire and inferno ignite and let go
//   aiAction(s, a)       → the ward when hurt, the wings and the inferno when enraged; fire and tail price as damage
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).dragonMoves = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { log, inside, dist, hit } = H;
    const M = (k) => `boss_dragon_${k}`;
    const live = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
    const isDragon = (a) => a?.boss === "dragon" && live(a);
    const foesOf = (s, a) => Object.values(s.actors).filter((u) => live(u) && u.id !== a.id && u.side !== a.side && u.side !== "wild");
    // R-20261221-26. The aim gives a direction, even when it is closer than the end of the flame.
    // Follow the center of each row. Wrap the outer tiles around the corner for diagonal shots,
    // keeping the same number of tiles at each depth without gaps or double hits.
    function breathTiles(s, a, tx, ty, length) {
      const dx = tx - a.x, dy = ty - a.y;
      if (!dx && !dy) return [];
      const across = Math.abs(dx) >= Math.abs(dy);
      const forward = across ? dx : dy, side = across ? dy : dx;
      const out = [];
      for (let depth = 1; depth <= length; depth++) {
        const center = Math.sign(side) * Math.round(depth * Math.abs(side / forward));
        const spread = Math.floor(depth / 2);
        for (let offset = center - spread; offset <= center + spread; offset++) {
          const overflow = Math.max(0, Math.abs(offset) - depth);
          const along = Math.sign(forward) * (depth - overflow);
          const lateral = Math.max(-depth, Math.min(depth, offset));
          const x = a.x + (across ? along : lateral), y = a.y + (across ? lateral : along);
          if (inside(s, x, y)) out.push([x, y]);
        }
      }
      return out;
    }

    function ignite(s, a, tiles) {
      if (!H.wildRules?.igniteFuel) return;
      const r = H.wildRules.igniteFuel(H.wildSnapshot(s), tiles, "the ground catches fire");
      if (!r.events.length) return;
      H.saveWildWorld(s, r.world);
      for (const ev of r.events) log(s, { ...ev, actor: a.id });
    }
    function wardTiles(s, a) {
      const out = [], R = 3;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) > R) continue;
        const x = a.x + dx, y = a.y + dy;
        if (inside(s, x, y)) out.push([x, y]);
      }
      return out;
    }
    function ward(s, a) {
      a.status.territory = { label: "Hoard Ward", owner: a.id, tiles: wardTiles(s, a), expiresAt: a.ownerTurns + 3 };
      log(s, { kind: "effect", actor: a.id, tiles: a.status.territory.tiles, text: `${a.name} claims the ground within 3: its hoard ward holds for three turns.`, why: ["Inside its territory the dragon takes 25% less damage. Lure it out."] });
      return true;
    }
    function diveVictim(s, a) {
      return foesOf(s, a).filter((u) => dist(s, a.x, a.y, u.x, u.y) <= 6).sort((p, q) => dist(s, a.x, a.y, p.x, p.y) - dist(s, a.x, a.y, q.x, q.y))[0] || null;
    }
    function wings(s, a) {
      const v = diveVictim(s, a);
      if (!v) { a.status.hover = { label: "Storm Wings", owner: a.id, expiresAt: a.ownerTurns + 1 }; log(s, { kind: "effect", actor: a.id, text: `${a.name} takes to the air with no one in reach to dive on.`, why: ["Hovering: contact cannot reach it; lines and fields still can."] }); return true; }
      a.status.hover = { label: "Storm Wings", owner: a.id, expiresAt: a.ownerTurns + 1 };
      log(s, { kind: "effect", actor: a.id, target: v.id, tiles: [[v.x, v.y]], text: `${a.name} dives on ${v.name} from the storm and takes to the air.`, why: ["The dive lands for 20. Hovering: contact cannot reach it; lines and fields still can."] });
      hit(s, a, v, { ability: M("stormWings"), name: "Storm Wings", concept: "diffusion", delivery: "line", damageType: "nigredo", tier: "refined" }, 20, ["The dive from the storm lands."]);
      return true;
    }

    const DragonMoves = {
      hovering: a => isDragon(a) && a.status?.hover?.expiresAt > a.ownerTurns,
      breathTiles,
      announces: (ability) => ability === M("inferno"),
      aim(s, a, m, tx, ty) {
        if (!isDragon(a)) return null;
        if (m.ability === M("hoardWard") && a.status?.territory && a.status.territory.expiresAt > a.ownerTurns) return { ok: false, error: "The hoard ward already stands: lure it out instead of layering it." };
        if (m.ability === M("stormWings") && !diveVictim(s, a)) return { ok: false, error: "No one within 6 to dive on." };
        return null;
      },
      resolve(s, a, inst) {
        if (inst?.delivery === "contact" && inst.effect === "classEffect") {   // holds, cuts and thefts never pass through damage.js
          const up = (inst.targets || []).map((id) => s.actors[id]).find((u) => DragonMoves.hovering(u));
          if (up) { log(s, { kind: "effect", actor: a.id, target: up.id, text: `${a.name} passes under ${up.name}: the Storm Wings hold it out of reach.`, why: ["Hovering: contact cannot reach it; lines and fields still can."] }); return true; }
        }
        if (!inst || !isDragon(a)) return null;
        if (inst.ability === M("hoardWard")) return ward(s, a);
        if (inst.ability === M("stormWings")) return wings(s, a);
        if (inst.ability === M("fireBreath")) { ignite(s, a, inst.tiles || []); return null; }
        if (inst.ability === M("inferno")) {
          const tiles = [];
          for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) tiles.push([x, y]);
          ignite(s, a, tiles);
          return null;
        }
        return null;
      },
      aiAction(s, a) {
        if (!isDragon(a)) return null;
        const has = (k) => (a.bossAbilityIds || []).includes(M(k));
        const go = (k, at) => { const act = { type: "ability", actor: a.id, ability: M(k), target: at }; return H.preview(s, act).ok ? act : null; };
        a.aiAbilities = (a.bossAbilityIds || []).filter((id) => ![M("hoardWard"), M("stormWings"), M("inferno")].includes(id));
        if (a.conditions?.enraged) {
          if (has("stormWings") && !a.status?.hover && diveVictim(s, a)) { const act = go("stormWings", [a.x, a.y]); if (act) return act; }
          if (has("inferno") && a.ultimateCharge >= s.rules.ultimateChargeMax) {
            const f = foesOf(s, a).sort((p, q) => dist(s, a.x, a.y, p.x, p.y) - dist(s, a.x, a.y, q.x, q.y))[0];
            if (f) { const act = go("inferno", [f.x, f.y]); if (act) return act; }
          }
        }
        if (has("hoardWard") && !(a.status?.territory && a.status.territory.expiresAt > a.ownerTurns) && a.lf < a.maxLF) { const act = go("hoardWard", [a.x, a.y]); if (act) return act; }
        return null;
      },
    };
    return { DragonMoves };
  })();
});
