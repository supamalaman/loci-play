"use strict";
// Interact (claude-interact-spec IX1): use a thing standing on the map. The table is interact-data.js; the action and its menu card
// are in engine/actions-field.js, and engine/turns.js asks rested() for the AP a sit is owed.
// Everything is kept on the battle, by fighter id, and never on the fighter: summons and clones are made from the player's own body.
//   s.interact.used[id][thing]  the round it was used
//   s.interact.rest[id]         AP owed at that fighter's next own turn
//   s.interact.shield[id]       they took the stand's shield (guardCut)
// The stand's weapon is the one exception: it joins passives.strikePotencyAdd, where a worn weapon is, so every reader counts it. Summons start with none.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./interact-data.js"));
  else root.ConceptCombatInteract = factory(root.ConceptCombatInteractData);
})(typeof self !== "undefined" ? self : this, function (D) {
  const T = D.TEXT, fill = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const priceOf = (s, row) => row.ap ?? s.rules.actionCosts.utility;
  // The fighter you play, and any other person in the fight (IX5). Not a summon, a soul out of its body, an animal, a thing that woke up, a boss or a passer-by.
  const may = (a) => a?.id === "player" || !!a && !a.summon && !a.soulOf && !a.companion && !a.beast && !a.courtAnimal && !a.awakened && !a.toy && !a.boss
    && a.side !== "civilian" && a.side !== "bystander" && !D.NOT_PEOPLE.includes(a.character);
  const kindOf = (o) => Object.keys(D.THINGS).find((k) => D.THINGS[k].object === o.type) || null;
  const used = (s, a, kind) => s.interact?.used?.[a.id]?.[kind] != null;

  // The things in reach, nearest edge of a big body counted. An object with a part in a story (a courtroom's evidence bench) isn't furniture.
  function inReach(s, a, H) {
    if (!may(a) || a.defeated) return [];
    const tiles = new Set(H.footprint(a).flatMap(([x, y]) => D.REACH.map(([dx, dy]) => `${x + dx},${y + dy}`)));
    return (s.arena.objects || []).filter((o) => tiles.has(`${o.x},${o.y}`) && kindOf(o) && !o.role && !o.dead && o.hp > 0
      && Math.abs(H.heightAt(s, o.x, o.y) - H.heightAt(s, a.x, a.y)) <= D.CLIMB && H.dreamSame(s, a.x, a.y, o.x, o.y));
  }

  const handlers = {
    rest(s, a, row) { ((s.interact ||= {}).rest ||= {})[a.id] = row.nextTurnAp; },
    arm(s, a, row) {
      a.passives = { ...(a.passives || {}), strikePotencyAdd: (a.passives?.strikePotencyAdd || 0) + row.strikeAdd };
      ((s.interact ||= {}).shield ||= {})[a.id] = true;
      const g = a.status?.guard;   // a Guard already up this turn is held with the new shield too; an Adaptive Brace or a Cower isn't a Guard
      if (g?.label === "Guard" && !g.damageType) a.status.guard = { ...g, multiplier: 1 - guardCut(s, a.id, 1 - (g.multiplier ?? s.rules.guardMultiplier)) };
    },
  };

  // Returns why not, or nothing when it is done. Every refusal comes before the AP is spent.
  function use(s, a, act, H) {
    if (!may(a)) return T.notYou;
    const at = Array.isArray(act.target) ? act.target : [], o = inReach(s, a, H).find((q) => q.x === at[0] && q.y === at[1]);
    if (!o) return T.nothing;
    const kind = kindOf(o), row = D.THINGS[kind];
    if (used(s, a, kind)) return T.used;
    if (H.grappled(s, a)) return T.held;
    const short = H.spendTempo(s, a, priceOf(s, row), `Interact: ${row.name}`); if (short) return short;
    (((s.interact ||= {}).used ||= {})[a.id] ||= {})[kind] = s.round;
    handlers[row.handler](s, a, row, o, H);
    H.log(s, { kind: "effect", actor: a.id, interact: kind, tiles: [[o.x, o.y]], text: a.id === "player" ? row.said : fill(row.seen, a), why: [fill(a.id === "player" ? row.does : row.doesSeen, { ...row, name: a.name })] });
  }

  // The menu rows, one for each thing in reach, already priced and refused by the engine.
  function rows(s, a, H, preview) {
    const near = inReach(s, a, H);
    return near.map((o) => {
      const row = D.THINGS[kindOf(o)], act = { type: "interact", actor: a.id, target: [o.x, o.y] }, pv = preview(s, act), ap = priceOf(s, row);
      return { act, label: `Interact: ${row.name}${near.length > 1 ? ` → (${o.x},${o.y})` : ""} · ${ap} AP`, cost: ap, off: !pv.ok, why: pv.ok ? "" : pv.error, help: fill(row.does, row) };
    });
  }

  // An owner turn begins: what a sit is owed, on top of `held` AP already banked, and never past the bank's own limit.
  function rested(s, a, held, H) {
    const owed = s.interact?.rest?.[a.id]; if (!owed) return 0;
    delete s.interact.rest[a.id];
    const n = Math.min(owed, Math.max(0, (s.rules.maxBankedActionPoints ?? 100) - held));
    if (a.id === "player") H.log(s, { kind: "tempo", actor: a.id, text: n ? fill(T.rested, { n }) : T.full });
    else if (n) H.log(s, { kind: "tempo", actor: a.id, text: fill(T.restedSeen, { n, name: a.name }) });
    return n;
  }

  // What the computer does here when it has nothing better to do (ai.js asks, after its own acts came to nothing). Behind rules.interactAi === false it never does.
  const asks = (s, a) => s.rules.interactAi !== false && may(a) && !!s.arena.objects?.length;
  const beside = (s, a, kind, H) => used(s, a, kind) ? null : inReach(s, a, H).find((o) => kindOf(o) === kind);
  const act = (a, o) => ({ type: "interact", actor: a.id, target: [o.x, o.y] });

  // Sit: a bench beside it, the price left over, more AP next turn for doing it, and no foe able to step in and strike.
  function sit(s, a, H) {
    const row = D.THINGS.bench, ap = priceOf(s, row), cap = s.rules.maxBankedActionPoints ?? 100;
    if (!asks(s, a) || a.tempo < ap || Math.min(cap, a.tempo - ap + row.nextTurnAp) <= a.tempo) return null;
    const o = beside(s, a, "bench", H); return o && !H.Instinct.threatened(s, a) ? act(a, o) : null;
  }

  // Arm: a stand beside it, or one walk away with the AP to take from it on arrival. The walk may not pass where a foe can strike, nor cost more than
  // one move over the straight way to `foe`. `walks` are the moves it could make and `left(x, y)` is the AP from a tile to that foe; `safe` says a walk ends unhurt. Everybody `may` lets in can Strike, so there is no kit to check.
  function arm(s, a, H, { walks, left, safe }) {
    const row = D.THINGS.weaponStand, ap = priceOf(s, row);
    if (!asks(s, a) || a.tempo < ap || used(s, a, "weaponStand")) return null;
    const stands = s.arena.objects.filter((o) => kindOf(o) === "weaponStand"); if (!stands.length) return null;
    const here = beside(s, a, "weaponStand", H); if (here) return act(a, here);
    const foes = H.Instinct.threats(s, a), exposed = ([x, y]) => foes.some((f) => H.dist(s, x, y, f.x, f.y) <= H.strikeRange(s, f));
    const oneMove = H.Injury.moveBudget(s, a, H.moveBudgetFor(s, a)) * s.rules.actionCosts.movePerPoint, straight = left(a.x, a.y);
    const ways = walks().filter((o) => o.tempoCost + ap <= a.tempo && beside(s, { ...a, x: o.to[0], y: o.to[1] }, "weaponStand", H) && !o.path.slice(1).some(exposed))
      .map((o) => ({ to: o.to, ap: o.tempoCost, all: o.tempoCost + left(...o.to) })).filter((w) => !Number.isFinite(straight) || w.all - straight <= oneMove);
    ways.sort((p, q) => p.all - q.all || p.ap - q.ap || p.to[1] - q.to[1] || p.to[0] - q.to[0]);
    const way = ways.find(safe); return way ? { type: "move", actor: a.id, to: way.to } : null;
  }

  // How much a Guard cuts (0 to 1), once the shield is counted. Only a Guard: a stance, Adaptive Brace and a Cower don't ask.
  function guardCut(s, id, cut) {
    const R = D.THINGS.weaponStand;
    return s.interact?.shield?.[id] ? Math.max(cut, Math.min(R.guardMax / 100, cut + R.guardAdd / 100)) : cut;
  }

  // One ordinary random battle in six has a stand on it. It is added to a finished map, on a roll of its own, so no map drawn from a seed changes.
  // Gives back the options it was given, untouched, when the roll says no or no tile will do.
  function placeStand(opts, seed, { V, G, hash }) {
    const S = D.STAND, arena = opts?.arenaData, you = opts?.participants?.find((p) => p.id === "player")?.at;
    if (!arena?.map || !you || hash(seed, "weapon-stand") >= S.chance) return opts;
    const objects = arena.objects || [], far = ([x, y], [u, v]) => Math.max(Math.abs(x - u), Math.abs(y - v));
    const stood = [...opts.participants.filter((p) => p.at).map((p) => p.at), ...(arena.spawns?.player || []), ...(arena.spawns?.enemy || [])];
    const built = new Set((arena.structures || []).flatMap((st) => (st.tiles || []).map((t) => `${t.x},${t.y}`)));
    const clear = (x, y) => V.data.rules.scatterOn.includes(arena.map[y]?.[x] || "#") && !built.has(`${x},${y}`) && !objects.some((o) => o.x === x && o.y === y);
    const level = (x, y) => +(arena.height?.[y]?.[x] || 0), faults = (a) => G.validate(a).errors || [], before = new Set(faults(arena));
    const n = Math.max(0, ...objects.map((o) => +String(o.id || "").replace(/\D/g, "") || 0)) + 1, tiles = [];
    arena.map.forEach((row, y) => [...row].forEach((_, x) => {
      const d = far([x, y], you); if (d < S.near[0] || d > S.near[1] || !clear(x, y) || stood.some((p) => far(p, [x, y]) < 2)) return;
      const beside = D.REACH.slice(1).filter(([dx, dy]) => clear(x + dx, y + dy) && Math.abs(level(x + dx, y + dy) - level(x, y)) <= D.CLIMB);
      if (beside.length > 1) tiles.push([hash(seed, `weapon-stand:${x},${y}`), x, y]);
    }));
    for (const [, x, y] of tiles.sort((a, b) => a[0] - b[0])) {
      const trial = { ...arena, objects: [...objects, V.makeObject(S.type, x, y, n)] };
      if (faults(trial).every((e) => before.has(e))) return { ...opts, arenaData: trial };
    }
    return opts;
  }

  return { inReach, use, rows, rested, sit, arm, guardCut, placeStand, data: D };
});
