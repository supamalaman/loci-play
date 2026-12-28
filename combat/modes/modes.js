"use strict";
// Game modes and win conditions (Mala, 2026-10-07):
//   Survive        a countdown: still standing when it ends = win.
//   Total victory  every enemy AND every monster gone.
//   Escape         reach the exit tile; enemies try to cut you off.
//   Assassinate    defeat the one or two marked enemies; the rest don't matter.
// In every mode the player loses when the hero (or the whole player side) falls.
//
//   const setup = setupMode("escape", { arena, hero: "player", enemies, seed });
//   outcome(setup, { round, units, wild })   → null | { winner: "player" | "enemy", reason }
//   guardTiles(arena, from, exits, n)       → where enemy AI should stand to block an escape
//   appearancesAllowed(setup, snapshot)     → false once Total victory has no enemies left (no endless spawns)
// Pure functions over the terrain modules' arena shape; the engine supplies snapshots.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../terrain/mapgen.js"), require("../terrain/terrain-data.js"), require("./objectives.js"));
  else root.ConceptCombatModes = factory(root.ConceptCombatMapgen, root.ConceptCombatTerrain, root.ConceptCombatObjectives);
})(typeof self !== "undefined" ? self : this, function (G, D, OBJ) {
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const K = (x, y) => x + "," + y;

  const modes = {
    survive:      { name: "Survive", rounds: 8, text: "Stay alive until the countdown runs out. Enemies and monsters keep coming.",
                    teaches: "Rates and time: trading space and cover for rounds." },
    // Mala, 2026-10-11: the wild never holds a battle open. A creeper, a fire or a feral pig left on the field does not
    // stand between a side and its victory, in any mode. (Total victory keeps its name and its rule that monsters stop
    // appearing once the last enemy falls; its win is now the same as Classic's.)
    totalVictory: { name: "Total victory", archived: true, text: "Defeat every enemy. Monsters stop arriving once the last one falls.",
                    teaches: "Managing the whole site: fires must burn out and creepers be cleared, not just foes beaten." },
    // archived (Mala, 2026-10-11): Escape, Assassinate and Total victory (the same win as Classic once the wild stopped
    // counting) are out of play: not offered on the setup screen and never
    // rolled by a random scenario. The rules and tests stay; campaigns may reuse them.
    escape:       { name: "Escape", archived: true, text: "Reach the exit tile, or leave no enemy standing. Your enemies will try to cut you off.",
                    teaches: "Connectivity and cuts: a route is safe only if no single blocked tile separates you from the exit." },
    assassinate:  { name: "Assassinate", archived: true, text: "Defeat the marked target. Everyone else is optional. If the target leaves the field alive (flees, escapes, is bribed away), you fail.",
                    teaches: "Priority: spend actions on what decides the outcome." },
    warfare:      { name: "Warfare", text: "Player, enemy, and wild factions clash across a larger field. Outlast the other side; the animals fight everyone but do not have to be cleared.",
                    teaches: "Three-way conflict: threats can be redirected by letting rival factions meet." },
    // Random-scenario objectives (SCENARIOS.md section 3.2; modes/objectives.js): the mode a scenario with a survive or hold objective runs in. Never offered
    // on a setup screen and never rolled as a mode of its own (`hidden`): modes/scenarios.js sets it, and the objective rides in rules.scenario.
    scenario:     { name: "Scenario", hidden: true, text: "A random scenario's own objective, with a clock.", teaches: "Reading the objective: the clock ends the fight whether or not you understood it." },
    // Sumo match S1 (cursor-sumo-match-spec, R-20261109-20, R-20261115-53): a bout on a marked dohyo. The live row sets `picks` (TR2): sumo-picks.js runs it. Without picks, only in tests, a ring-out or a submission wins.
    // Never offered on a setup screen (`hidden`): the sumoBout scenario row sets it and lays the clay keys in rules.sumo.dohyo.
    sumo:         { name: "Sumo match", hidden: true, text: "Pick Charge, Grip or Sidestep at the same moment as your rival. Win a pick to push them back. Lose one at the edge and you are out.",
                    teaches: "Reading a rival: what they did last tells you what they may do next." },
    melee:        { name: "Melee", text: "Every crew fights every other crew. Last crew standing wins; your side falling is a loss whatever rivals remain.",
                    teaches: "Multi-sided conflict: rivals damage each other while you pick the moment." },
  };

  function roll(seed, tag) {
    let h = 2166136261;
    for (const c of `${seed}:${tag}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // Walking reachability (no Climb) with some tiles treated as blocked.
  function reachable(arena, from, blocked = new Set()) {
    const seen = new Set([K(...from)]), q = [from];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, k = K(nx, ny);
        if (seen.has(k) || blocked.has(k) || G.stepCost(arena, x, y, nx, ny) == null) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    return seen;
  }

  // Chokepoints between `from` and any exit: tiles whose blocking disconnects them (graph cut vertices).
  function chokepoints(arena, from, exits) {
    const base = reachable(arena, from);
    if (!exits.some((e) => base.has(K(...e)))) return [];
    const out = [];
    for (const k of base) {
      if (k === K(...from) || exits.some((e) => K(...e) === k)) continue;
      const r = reachable(arena, from, new Set([k]));
      if (!exits.some((e) => r.has(K(...e)))) out.push(k.split(",").map(Number));
    }
    return out;
  }

  // Where blockers should stand: chokepoints nearest the exit first (holding a true cut). With no
  // chokepoint, a screen of tiles 1–3 steps from the exit on the cheapest routes, at least 2 apart,
  // so guards contest the approach without welding the exit shut.
  function guardTiles(arena, from, exits, n = 3) {
    const toExit = new Map();
    for (const e of exits) for (const [k, c] of G.walkCosts(arena, e)) if (!toExit.has(k) || c < toExit.get(k)) toExit.set(k, c);
    const choke = chokepoints(arena, from, exits).sort((a, b) => (toExit.get(K(...a)) ?? 99) - (toExit.get(K(...b)) ?? 99));
    if (choke.length >= n) return { tiles: choke.slice(0, n), cut: true };
    const fromCost = G.walkCosts(arena, from), total = Math.min(...exits.map((e) => fromCost.get(K(...e)) ?? Infinity));
    const onRoute = [...fromCost.keys()].filter((k) => (fromCost.get(k) + (toExit.get(k) ?? 99)) <= total + 2 && (toExit.get(k) ?? 99) <= 3 && !exits.some((e) => K(...e) === k) && k !== K(...from));
    onRoute.sort((a, b) => (toExit.get(b) - toExit.get(a)) || (a < b ? -1 : 1));       // screen a little out from the exit
    const picked = choke.map((c) => K(...c));
    const apart = (k) => picked.every((p) => { const [ax, ay] = p.split(",").map(Number), [bx, by] = k.split(",").map(Number); return Math.abs(ax - bx) + Math.abs(ay - by) >= 2; });
    for (const k of onRoute) { if (picked.length >= n) break; if (!picked.includes(k) && apart(k)) picked.push(k); }
    return { tiles: picked.map((k) => k.split(",").map(Number)), cut: choke.length > 0 };
  }

  // The hold zone (SCENARIOS.md 3.2): the 3 tiles of the cut between the player's spawn and the enemy spawns that lie nearest the middle of the map, else the
  // three walkable tiles of the central column. Laid once at setup so outcome() stays cheap.
  function holdZone(arena) {
    if (arena.fordTiles) return Object.keys(arena.fordTiles).map(k => k.split(",").map(Number));
    const from = arena.spawns?.player?.[0], exits = arena.spawns?.enemy || [], h = arena.map.length, w = arena.map[0].length, mid = [(w - 1) / 2, (h - 1) / 2];
    const dist = ([x, y]) => Math.abs(x - mid[0]) + Math.abs(y - mid[1]);
    const cuts = from && exits.length ? chokepoints(arena, from, exits).sort((a, b) => dist(a) - dist(b) || a[1] - b[1] || a[0] - b[0]) : [];
    if (cuts.length >= 3) return cuts.slice(0, 3);
    const col = Math.floor(w / 2), tiles = [];
    for (let y = 0; y < h; y++) if (G.stepCost(arena, col, y, col, y) != null || (arena.map[y][col] !== "#" && arena.map[y][col] !== "~")) tiles.push([col, y]);
    tiles.sort((a, b) => dist(a) - dist(b) || a[1] - b[1]);
    return [...cuts, ...tiles.filter((t) => !cuts.some((c) => c[0] === t[0] && c[1] === t[1]))].slice(0, 3);
  }

  // The exit on the far edge from the hero's start (escape, and the scenario `exit` objective SC19): reachable, not an enemy's spawn, the most
  // open approach (3 walkable neighbours: no corners or pockets), then the hardest to reach. null when the far edge has no reachable tile.
  function farExit(arena, seed, enemies) {
    const start = arena.spawns.player[0], w = arena.map[0].length;
    const farX = start[0] < w / 2 ? w - 1 : 0;
    const costs = G.walkCosts(arena, start);
    const enemySpawns = arena.spawns.enemy || [];
    const cands = [];
    for (let y = 0; y < arena.map.length; y++) {
      if (!costs.has(K(farX, y))) continue;
      if ((arena.objects || []).some((o) => o.x === farX && o.y === y && o.blocksMove)) continue;
      if (enemySpawns.some(([ex, ey]) => ex === farX && ey === y)) continue;
      const open = DIRS.filter(([dx, dy]) => G.stepCost(arena, farX, y, farX + dx, y + dy) != null).length;
      cands.push({ at: [farX, y], open, cost: costs.get(K(farX, y)), r: roll(seed, "exit:" + y) });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => b.open - a.open || b.cost - a.cost || a.r - b.r);
    const exits = [cands[0].at];
    const guard = guardTiles(arena, start, exits, Math.max(1, enemies.length));
    return { exits, guard };
  }

  // The pursuit's way out, marked again for each squad: the open edge tile the runner can walk to, `atLeast` steps off, that they are nearest to compared
  // with the squad (measured: qa-evidence/exit.txt on the PP1 shelf). With no edge tile that far, the farthest one they can reach; null when they can reach none.
  function pursuitExit(arena, from, squad, atLeast, seed, tiles) {
    const costs = G.walkCosts(arena, from), away = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const open = tiles.filter((t) => costs.has(K(...t)) && away(t, from) > 0).map((at) => ({ at, far: away(at, from), lead: Math.min(...squad.map((q) => away(at, q)), 99) - away(at, from), r: roll(seed, "way-out:" + K(...at)) }));
    const fits = open.filter((c) => c.far >= atLeast);
    const best = fits.length ? fits.sort((a, b) => b.lead - a.lead || a.r - b.r)[0] : open.sort((a, b) => b.far - a.far || b.lead - a.lead || a.r - b.r)[0];
    return best?.at || null;
  }

  // rules: the battle's rules (engine.js passes s.rules); a scenario reads its objective there, and only an `exit` objective lays an exit.
  function setupMode(mode, { arena, hero = "player", enemies = [], seed = 0, rounds, rules } = {}) {
    if (!modes[mode]) throw new Error(`unknown mode ${mode}`);
    const s = { mode, name: modes[mode].name, hero, seed };
    if (mode === "scenario") s.zone = holdZone(arena);
    if (mode === "scenario" && rules?.scenario?.objective?.kind === "exit" && arena.spawns?.player?.[0]) Object.assign(s, farExit(arena, seed, enemies) || {});   // SC19 Back Door; no reachable far-edge tile: no exit, and the clock or a cleared field ends it
    if (mode === "scenario" && rules?.scenario?.objective?.kind === "bells" && OBJ) s.bells = OBJ.bellsSetup(enemies);   // The Last Bell
    if (mode === "scenario" && rules?.scenario?.objective?.kind === "pursuit") Object.assign(s, { exits: [], pursuit: { step: -1, since: 0, opens: 0, court: false, spent: false } });   // no squad yet: the first walks in as round 1 begins (law/dispatch.js pursuitRound)
    if (mode === "survive") s.rounds = rounds || modes.survive.rounds + Math.max(0, enemies.length - 1) * 2;
    if (mode === "assassinate") {
      const count = enemies.length >= 3 ? 2 : 1;
      const ranked = enemies.map((e) => ({ id: e.id, lf: e.maxLF || e.lf || 0, r: roll(seed, "mark:" + e.id) }))
        .sort((a, b) => b.lf - a.lf || a.r - b.r);
      s.targets = ranked.slice(0, count).map((e) => e.id);
    }
    if (mode === "sumo") s.dohyo = (rules?.sumo?.dohyo || arena?.dohyo || []).slice();   // the clay, as "x,y" keys (Sumo S1)
    if (mode === "sumo" && rules?.sumo?.picks) Object.assign(s, { picks: true, marks: (rules.sumo.marks || []).map((m) => m.slice()) });   // TR1: the bout is hidden picks (modes/sumo-picks.js)
    if (mode === "escape") {
      const found = farExit(arena, seed, enemies);
      if (!found) throw new Error("escape: no reachable exit tile on the far edge");
      Object.assign(s, found);
    }
    return s;
  }

  // The end of a round, for an objective that scores by the round: what to log, or null.
  const roundEnd = (setup, snap) => (setup.mode === "scenario" && OBJ ? OBJ.roundEnd(setup, snap, snap.rules) : null);

  // snapshot = { round, units: [{ id, side, x, y, defeated }], wild: [monsters] }
  function outcome(setup, snap) {
    const alive = (u) => u && !u.defeated && (u.lf == null || u.lf > 0) && u.kind !== "asset";   // Investor IV1: a ledger never holds a fight open (T13)
    // Civilians and bystanders (the Tourist, side "bystander") are nobody's crew: they never hold a battle open or lose it.
    const neutral = (u) => u.side === "civilian" || u.side === "bystander" || u.kind === "asset";
    // Nonlethal victory (NONLETHAL.md N3): a unit incapacitated with at least one own turn still to come is out of the fight for a side's elimination
    // (not `standing`: engine/instinct.js already defines that name). It is read for side elimination only, never for a marked target.
    const subdued = (u) => !!u && alive(u) && (u.states?.incapacitated?.count ?? 0) >= 1;
    const unsubdued = (u) => alive(u) && !subdued(u);
    // Sealing: a foe bound in a vessel is out of the fight, as in a classic battle (true-forms.js holdsOpen). Only the player seals, and only foes.
    // Kept apart from unsubdued: that one also decides whether the player's side is beaten, and a sealed foe never wins the battle by being sealed.
    const bound = (u) => u.side === "enemy" && alive(u) && !!u.status?.sealedBeast;
    const fights = (u) => unsubdued(u) && !bound(u);
    const inVessels = (us) => `${us.map((u) => u.name || u.id).join(" and ")} ${us.length > 1 ? "are sealed in vessels" : "is sealed in a vessel"}`;
    const how = (us) => (us.some((u) => u.persuaded) ? "terms" : "sealed");
    // A win with somebody still in a vessel. Non-lethal by the classic reading: nobody died, or somebody was talked down or subdued.
    const sealedEnd = (losers, lead) => {
      const out = losers.filter(subdued), spared = losers.every((u) => !u.defeated || u.knockedOut || u.escaped || u.notArrived);
      return { winner: "player", how: how(losers), ...(spared || out.length || losers.some((u) => u.persuaded) ? { nonLethal: true } : {}), ...(out.length ? { subdued: out.map((u) => u.id) } : {}),
        reason: `${lead} ${inVessels(losers.filter(bound))}.` };
    };
    const subdueEnd = (winner, losers, reason) => ({ winner, nonLethal: true, subdued: losers.filter(subdued).map((u) => u.id), reason });
    // Terms (Mala, R-20261122-79): whoever came to terms has left the field. A win over a side that talked its way out is non-lethal.
    const talked = (u) => !!u.persuaded && !!u.escaped;
    const won = (losers, reason, then) => losers.some(talked) ? { winner: "player", how: "terms", nonLethal: true, ...(losers.every(talked) ? { persuaded: true } : {}), reason: then } : { winner: "player", reason };
    const hero = snap.units.find((u) => u.id === setup.hero);
    const playerSide = snap.units.filter((u) => u.side === "player");
    if (setup.mode === "warfare") {
      const counts = {
        player: playerSide.filter(unsubdued).length,
        enemy: snap.units.filter((u) => u.side === "enemy" && (playerSide.some(unsubdued) ? fights(u) : unsubdued(u))).length,
        wild: (snap.wild || []).filter((u) => u.form === "unit" && alive(u)).length,
      };
      // The wild fights as a faction but does not hold the battle open: once only one of the two sides of units is left,
      // that side has won, whatever animals remain. The wild wins only by outlasting both.
      if (counts.player && counts.enemy) return null;
      const standing = counts.player ? ["player"] : counts.enemy ? ["enemy"] : counts.wild ? ["wild"] : [];
      if (standing.length === 1) {
        const winner = standing[0], name = { player: "Player", enemy: "Enemy", wild: "Wild" }[winner];
        if (winner === "player" && snap.units.some(bound)) return sealedEnd(snap.units.filter((u) => u.side === "enemy"), "Player faction is the last standing.");
        const out = snap.units.filter((u) => u.side !== winner && !neutral(u) && subdued(u));   // a faction that was subdued, not killed, loses non-lethally
        return out.length && winner !== "wild" ? subdueEnd(winner, out, `${name} faction is the last standing; the rest are subdued.`) : winner === "player" ? won(snap.units.filter((u) => u.side === "enemy"), "Player faction is the last standing.", "Player faction is the last standing; the enemy came to terms.") : { winner, reason: `${name} faction is the last standing.` };
      }
      return { winner: "none", reason: "Every faction has fallen." };
    }
    if (setup.verdict) return { ...setup.verdict };   // TR1: the judges ended a pick bout (modes/sumo-picks.js)
    if (setup.mode === "sumo") {   // Sumo match S1: last side with a fighter still on the clay wins (D4: ring-out and submit wins are non-lethal)
      const stood = (u) => u.side === "player" && !!u.standDownUntil && u.standDownUntil >= snap.round;   // Parley: a player side that has all stood down loses on forced terms, as in a classic battle
      const out = (u) => !!u.ringOut || !!u.submitted || !!u.persuaded || stood(u);   // Parley: a fighter come to terms is out of the bout
      const helper = (u) => !!(u.summon || u.companion || u.beast || u.communed || u.eventActor);   // helpers ring out too, but only the fighters hold a corner in the bout
      const inBout = (u) => !neutral(u) && !helper(u) && unsubdued(u) && !out(u) && !u.notArrived;
      const sides = ["player", "enemy"];   // the two corners; event arrivals on other sides never hold a bout open
      const left = sides.filter((side) => snap.units.some((u) => u.side === side && inBout(u)));
      if (left.length > 1) return null;
      if (!left.length) {   // both corners out at one check (S1b, R-20261204-31): ring-out, submit or terms stay non-lethal; any fighter downed by LF makes it "Both corners fall."
        const fell = snap.units.some((u) => sides.includes(u.side) && !u.notArrived && !helper(u) && !neutral(u) && !out(u) && !subdued(u) && !u.knockedOut && !u.escaped);
        return fell ? { winner: "none", reason: "Both corners fall." } : { winner: "none", nonLethal: true, reason: "Both out of the ring." };
      }
      const winner = left[0], losers = snap.units.filter((u) => sides.includes(u.side) && u.side !== winner && !u.notArrived && !helper(u));
      const champ = snap.units.find((u) => u.side === winner && inBout(u));
      const downed = losers.filter((u) => !out(u) && !subdued(u) && !u.knockedOut);   // LF to 0: a plain win, no non-lethal flag
      if (downed.length) return { winner, reason: `${champ?.name || "The last fighter on the clay"} takes the bout: ${downed.map((u) => u.name || u.id).join(" and ")} ${downed.length > 1 ? "are" : "is"} down.` };
      const ringed = losers.some((u) => u.ringOut), tapped = losers.some((u) => u.submitted);
      if (!ringed && !tapped && losers.some((u) => u.persuaded)) return { winner, how: "terms", nonLethal: true, reason: "Enemy Persuaded." };
      if (!ringed && !tapped && losers.some(stood)) return { winner, how: "terms", nonLethal: true, forcedTerms: true, reason: "Forced terms: retreat." };
      if (!ringed && !tapped) return subdueEnd(winner, losers, `${champ?.name || "The last fighter on the clay"} takes the bout: the other corner is subdued.`);
      return { winner, nonLethal: true, reason: ringed ? `Ring-out. ${champ?.name || "The last fighter on the clay"} takes the bout.` : "Submitted." };
    }
    if (setup.mode === "melee") {   // sub-faction melee (Mala, 2026-10-17): N crews, last standing wins
      const crews = {};
      for (const u of snap.units) { if (fights(u) && !neutral(u)) crews[u.side] = (crews[u.side] || 0) + 1; }
      const standing = Object.keys(crews);
      const ownSub = playerSide.filter(subdued), othersSub = snap.units.filter((u) => u.side !== "player" && !neutral(u) && subdued(u));
      if (!crews.player) return ownSub.length ? subdueEnd("enemy", ownSub, "Your side is subdued in the melee.") : { winner: "enemy", reason: "Your side fell in the melee." };
      if (standing.length === 1 && snap.units.some(bound)) return sealedEnd(snap.units.filter((u) => u.side !== "player" && !neutral(u)), "Your side is the last standing.");
      if (standing.length === 1) return othersSub.length ? subdueEnd("player", othersSub, "Your side is the last standing; the rest are subdued.") : won(snap.units.filter((u) => u.side !== "player" && !neutral(u)), "Your side is the last standing.", "Your side is the last standing; the rest came to terms.");
      return null;
    }
    // Death's door (summons): a downed hero whose unbidden summon still stands has not lost yet.
    const heldAtDoor = !!(hero?.deathDoor && snap.units.some((u) => u.id === hero.deathDoor.summon && alive(u)));
    // Mala, 2026-10-11: the fight is not over while anyone on the hero's side is still on the field. A fallen hero's
    // allies, summons and communed plants fight on (or flee); the loss comes when the last of them is down or gone.
    const heroDown = !alive(hero) && !heldAtDoor;
    if (!playerSide.some(unsubdued) && playerSide.some(alive)) {   // nobody on the hero's side can act, and not all of them are down: subdued (NONLETHAL.md N3)
      const foes = snap.units.filter((u) => u.side === "enemy");
      if (!foes.length || foes.some(alive))   // every enemy dead falls through to the base rules (a win); otherwise this side is subdued
        return foes.length && !foes.some(unsubdued) ? subdueEnd("none", playerSide.concat(foes), "Every unit on both sides is subdued or down.") : subdueEnd("enemy", playerSide, "Your side is subdued.");
    }
    if (!playerSide.some(alive)) return { winner: "enemy", reason: hero?.deathDoor ? "The hero has fallen, and the summon that stood over them is gone." : playerSide.length > 1 ? "The hero has fallen, and no one is left to fight on." : "The hero has fallen." };
    const enemies = snap.units.filter((u) => u.side === "enemy");
    const sealedOut = enemies.some(bound) && !enemies.some(fights);   // the last foes standing are all in vessels, or subdued
    if (heroDown && ["escape"].includes(setup.mode))   // nobody can carry the hero out; what is left is to win the field
      return enemies.some(bound) && !enemies.some((u) => alive(u) && !bound(u)) ? sealedEnd(enemies, "The hero is down, but their allies hold the field.") : !enemies.some(alive) ? { winner: "player", reason: "The hero is down, but their allies hold the field." } : null;
    switch (setup.mode) {
      case "scenario":   // random-scenario objectives with a clock (modes/objectives.js); the player's side gone was decided above
        return OBJ ? OBJ.outcome(setup, snap, snap.rules) : null;
      case "survive":
        return snap.round > setup.rounds ? { winner: "player", reason: `Survived ${setup.rounds} rounds.` } : null;
      case "totalVictory":
        if (sealedOut) return sealedEnd(enemies, "No enemy is left to fight.");
        return enemies.length && !enemies.some(unsubdued) ? (enemies.some(alive) ? subdueEnd("player", enemies, "Every enemy is subdued.") : won(enemies, "Every enemy defeated.", "Every enemy is defeated or has come to terms.")) : null;
      case "escape":
        if (setup.exits.some(([x, y]) => hero.x === x && hero.y === y)) return { winner: "player", reason: "Reached the exit." };
        // Mala, 2026-10-11: with no enemy left standing there is nobody to cut the hero off, so the escape is won.
        // Wild monsters do not hold the battle open.
        if (sealedOut) return sealedEnd(enemies, "No enemy is left to stop the escape.");
        return enemies.length && !enemies.some(unsubdued) ? (enemies.some(alive) ? subdueEnd("player", enemies, "No enemy is left to stop the escape; the rest are subdued.") : won(enemies, "No enemy is left to stop the escape.", "No enemy is left to stop the escape; they came to terms.")) : null;
      case "assassinate":
        // Mala, 2026-10-08: a marked target that leaves alive is a FAILURE, however it leaves: fled in fear,
        // escaped, bribed, talked off the field. Only a target brought down counts.
        for (const id of setup.targets) {
          const u = snap.units.find((q) => q.id === id);
          if (u && !talked(u) && (u.escaped || u.fled || u.leaveReason))   // the engine's leaveBattle always records why
            return { winner: "enemy", reason: `The marked target escaped alive (${u.leaveReason || "fled"}); the assassination failed.` };
        }
        const marks = setup.targets.map((id) => snap.units.find((u) => u.id === id)), caught = marks.filter((u) => u && bound(u));
        if (marks.some((u) => alive(u) && !(sealedOut && bound(u)))) return null;   // a sealed mark can still slip out, so the hunt goes on while anybody else fights
        // A mark who comes to terms is dealt with: the battle always has a way to be won (planner, loop 1a27453ce54).
        const agreed = setup.targets.map((id) => snap.units.find((u) => u.id === id)).filter((u) => u && talked(u));
        if (agreed.length) return { winner: "player", how: "terms", nonLethal: true, assassinated: false, reason: `${agreed.map((u) => u.name || u.id).join(" and ")} came to terms: no longer a target. A non-lethal victory, not an assassination.` };
        // Mala, 2026-10-08: an immortal is knocked out, never killed, so it can't be assassinated; downing it is a non-lethal win.
        const undying = setup.targets.map((id) => snap.units.find((u) => u.id === id)).filter((u) => u?.knockedOut);
        if (undying.length) return { winner: "player", nonLethal: true, assassinated: false,
          reason: `${undying.map((u) => u.name || u.id).join(" and ")} can't die: knocked out, not killed. A non-lethal victory, not an assassination.` };
        const slain = marks.some((u) => u?.defeated && !u.knockedOut && !u.escaped);   // two marks: one killed, one caught
        if (caught.length) return { winner: "player", how: how(caught), ...(slain ? {} : { nonLethal: true }), assassinated: false,
          reason: `${inVessels(caught)}: no longer a target. ${slain ? "The other mark is down." : "A non-lethal victory, not an assassination."}` };
        return { winner: "player", reason: `Marked target${setup.targets.length > 1 ? "s" : ""} defeated.` };
    }
    return null;
  }

  // Sumo S1: is this tile clay? Outside a sumo bout every tile is.
  function onClay(setup, x, y) {
    if (setup?.mode !== "sumo") return true;
    return (setup.dohyo || []).includes(K(x, y));
  }
  // Sumo S1: a fighter leaves the bout alive (spec: defeated, ringOut, spared; Fame reads spared). Returns the log line.
  function markRingOut(u, byId, forced) {
    Object.assign(u, { ringOut: true, spared: true, defeated: true, tempo: 0, ...(byId ? { defeatedBy: byId } : {}) });
    return forced ? `${u.name || u.id} is forced from the dohyō.` : `${u.name || u.id} steps out of the clay.`;
  }

  // Sumo S1: the fighters standing off the clay on land after an action ("steps out"). A unit not yet arrived, in a dream, or in an
  // astral or deep pocket (east of landW, engine/astral.js openPocket) is not on the land and is never judged.
  function steppedOut(setup, units, landW) {
    if (setup?.mode !== "sumo") return [];
    return (units || []).filter((u) => u && !u.defeated && !u.notArrived && !u.dream && Number.isInteger(u.x) && Number.isInteger(u.y)
      && (landW == null || u.x < landW) && (u.side === "player" || u.side === "enemy") && !onClay(setup, u.x, u.y));
  }

  // Monsters keep appearing in every mode, except that Total victory stops new appearances once
  // the last enemy falls, so the board can actually be cleared.
  function appearancesAllowed(setup, snap) {
    if (setup.mode !== "totalVictory") return true;
    return snap.units.some((u) => u.side === "enemy" && !u.defeated && (u.lf == null || u.lf > 0));
  }

  // What the HUD shows.
  function objectiveText(setup, snap) {
    if (setup.mode === "warfare") {
      const p = snap.units.filter((u) => u.side === "player" && !u.defeated).length;
      const e = snap.units.filter((u) => u.side === "enemy" && !u.defeated).length;
      const w = (snap.wild || []).filter((u) => u.form === "unit" && !u.defeated).length;
      return `Warfare · Player ${p} / Enemy ${e} / Wild ${w}`;
    }
    if (setup.mode === "melee") {
      const crews = {};
      for (const u of snap.units) { if (!u.defeated && u.side !== "civilian" && u.side !== "bystander") crews[u.side] = (crews[u.side] || 0) + 1; }
      return `Melee · ${Object.entries(crews).map(([s, n]) => `${s} ${n}`).join(" / ")}`;
    }
    if (setup.mode === "scenario") return OBJ ? OBJ.text(setup, snap, snap.rules) : "Scenario";
    if (setup.mode === "survive") return `Survive: ${Math.max(0, setup.rounds - snap.round + 1)} round${setup.rounds - snap.round + 1 === 1 ? "" : "s"} left`;
    if (setup.mode === "escape") return `Escape: reach (${setup.exits[0].join(",")})`;
    if (setup.mode === "assassinate") return `Assassinate: ${setup.targets.join(" and ")}`;   if (setup.mode === "sumo") return "Sumo match: push them out of the ring";   // 1.3.586 merge fix (Thimbleful IN): a bout fell through to the Total victory line
    const e = snap.units.filter((u) => u.side === "enemy" && !u.defeated).length, m = (snap.wild || []).filter((w) => !(w.form === "field" && w.owner != null)).length;   // a mat somebody seeded is not a monster to beat
    return `Total victory: ${e} enem${e === 1 ? "y" : "ies"}, ${m} monster${m === 1 ? "" : "s"} left`;
  }

  // Modes in play: what a setup screen offers and a random scenario may roll.
  const playable = () => Object.keys(modes).filter((id) => !modes[id].archived && !modes[id].hidden);
  return { modes, playable, setupMode, pursuitExit, outcome, roundEnd, onClay, steppedOut, markRingOut, appearancesAllowed, objectiveText, chokepoints, guardTiles, reachable };
});
