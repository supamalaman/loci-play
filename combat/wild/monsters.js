"use strict";
// Wild monsters: pure rules over a world snapshot. Destined for ~/loci/web/combat/wild/.
//
//   world = {
//     seed, round,
//     arena: { map, height, objects, structures, archetype },     // terrain modules' arena shape
//     units: [{ id, side, x, y, lf, maxLF, defeated }],            // every non-wild combatant
//     wild:  [ monster entries (see spawn()) ],
//     wet: { "x,y": untilRound }, treated: [objectId], bait: [{ x, y, untilRound }],
//     recent: { groundStrikesOnFuel, cisternBursts: [[x,y]], bridgeCollapsesOverWater: [[x,y]] }   // this round's triggers
//   }
//
//   useItem(world, item, at)  → { world, events }   (player or AI spends an item)
//   telegraph(world)          → [{ id, kind, text, tiles }]  public intents shown at round start
//   environmentPhase(world)   → { world, events }   runs after every owner turn: act, spread, flee, appear
//
// Every roll is seeded from (seed, round, monster id, tag). Unit damage is applied to world.units
// AND returned as events ({ kind: "wildHit", target, damage, channel, push }) for the engine to
// apply and log. Wild monsters hurt every side; they never hurt each other.
// Terrain modules live in ../terrain/ once this sits in ~/loci/web/combat/wild/; while staged
// elsewhere, set LOCI_TERRAIN to that folder (with a trailing slash).
const TERRAIN = typeof module === "object" && module.exports ? (process.env.LOCI_TERRAIN || "../terrain/") : "";
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./monsters-data.js"), require(TERRAIN + "mapgen.js"), require(TERRAIN + "vegetation.js"), require(TERRAIN + "structures.js"), require(TERRAIN + "terrain-data.js"));
  else root.ConceptCombatWild = factory(root.ConceptCombatWildData, root.ConceptCombatMapgen, root.ConceptCombatVegetationRules, root.ConceptCombatStructures, root.ConceptCombatTerrain);
})(typeof self !== "undefined" ? self : this, function (W, G, VR, S, D) {
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const K = (x, y) => x + "," + y, P = (k) => k.split(",").map(Number);
  const inside = (a, x, y) => y >= 0 && y < a.map.length && x >= 0 && x < a.map[0].length;
  const man = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
  const clone = (w) => JSON.parse(JSON.stringify(w));

  // FNV-1a over the key, then murmur3's fmix32 finalizer. Without the finalizer, keys that differ
  // only in their last characters (neighbouring tiles) give nearly identical rolls.
  function roll(w, id, tag) {
    let h = 2166136261;
    for (const c of `${w.seed}:${w.round}:${id}:${tag}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const living = (w) => w.units.filter((u) => !u.defeated && u.lf > 0);
  const isGaia = (u) => !!u?.gaia || u?.id === "companion-kaipo";   // Kaipo (engine/kaipo.js): no animal hunts him either. Boss Gaia, tagged by wildSnapshot (Mala, 2026-10-18: wilds never attack her)
  const prey = (w) => living(w).filter((u) => !isGaia(u));   // candidate victims: Gaia is never one (bead beasts are actors, not wilds, so the bead exception is automatic)
  const biteAt = (w, x, y) => { const u = unitAt(w, x, y); return u && !isGaia(u) ? u : null; };   // strikes skip her tile; movement blocking still uses unitAt
  // A body may be wider than one tile (the Kraken, two by two): (x, y) is its corner. For a body of one tile each of these is the plain tile test.
  const covers = (u, x, y) => x >= u.x && x < u.x + (u.size?.w || 1) && y >= u.y && y < u.y + (u.size?.h || 1);
  const nearest = (u, x, y) => [Math.max(u.x, Math.min(x, u.x + (u.size?.w || 1) - 1)), Math.max(u.y, Math.min(y, u.y + (u.size?.h || 1) - 1))];
  const apart = (a, b) => { const span = (p, pw, q, qw) => Math.max(0, q - (p + pw - 1), p - (q + qw - 1));   // steps between two bodies, edge to edge
    return span(a.x, a.size?.w || 1, b.x, b.size?.w || 1) + span(a.y, a.size?.h || 1, b.y, b.size?.h || 1); };
  const big = (u) => (u?.size?.w || 1) > 1 || (u?.size?.h || 1) > 1;
  const body = (u, x = u.x, y = u.y) => { const out = []; for (let dy = 0; dy < (u.size?.h || 1); dy++) for (let dx = 0; dx < (u.size?.w || 1); dx++) out.push([x + dx, y + dy]); return out; };
  const ringOf = (m) => big(m) ? body(m).flatMap(([x, y]) => DIRS.map(([dx, dy]) => [x + dx, y + dy])).filter(([x, y]) => !covers(m, x, y)) : DIRS.map(([dx, dy]) => [m.x + dx, m.y + dy]);   // every tile a body touches
  const unitAt = (w, x, y) => living(w).find((u) => covers(u, x, y)) || null;
  const wildAt = (w, x, y) => w.wild.find((m) => m.form === "unit" && covers(m, x, y)) || null;
  // Can a big body lie with its corner at (x, y)? Every tile its ground (water for a swimmer, the Kraken; walkable land for
  // anyone else, the Sasquatch, S1), and nobody else on any of them.
  const swims = (m) => !!(m?.waterOnly || W.monsters[m?.kind]?.waterOnly);
  const lies = (w, m, x, y, ground = swims(m) ? (px, py) => ["w", "~"].includes(w.arena.map[py]?.[px]) : (px, py) => walkable(w, px, py)) => body(m, x, y).every(([px, py]) => { const o = unitAt(w, px, py) || wildAt(w, px, py); return ground(px, py) && (!o || o.id === m.id); });
  const objAt = (w, x, y) => (w.arena.objects || []).find((o) => o.x === x && o.y === y) || null;
  const walkable = (w, x, y) => inside(w.arena, x, y) && !D.terrain[w.arena.map[y][x]].blocksMove && !(objAt(w, x, y) || {}).blocksMove;

  // Cheapest walking route for a monster (terrain step costs; units and other monsters block).
  // deepWater (kraken, 2026-11-05): pools ("~") are unwalkable ground to everything else, but a deep
  // swimmer treats them as water at the shallow cost.
  function route(w, from, isGoal, budget = 99, onlyWater = false, deepWater = false, mover = null) {   // mover: passed for a big body, which must lie whole at every step
    const wet = (x, y) => ["w", "~"].includes(w.arena.map[y]?.[x]);
    const dist = new Map([[K(...from), 0]]), prev = new Map(), done = new Set();
    for (;;) {
      let best = null;
      for (const [k, d] of dist) if (!done.has(k) && (!best || d < best[1])) best = [k, d];
      if (!best) return null;
      const [k, d] = best; done.add(k);
      const [x, y] = P(k);
      if (k !== K(...from) && isGoal(x, y)) { const path = [[x, y]]; let c = k; while (prev.has(c)) { c = prev.get(c); path.unshift(P(c)); } return { path, cost: d }; }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, nk = K(nx, ny);
        const goal = isGoal(nx, ny);
        if (big(mover) && !lies(w, mover, nx, ny)) continue;
        if (onlyWater && !wet(nx, ny)) continue;   // the porgy never beaches: water tiles only
        if (!goal && !big(mover) && (unitAt(w, nx, ny) || wildAt(w, nx, ny))) continue;
        const c = goal && (unitAt(w, nx, ny) || objAt(w, nx, ny)) ? 1 : deepWater && w.arena.map[ny]?.[nx] === "~" ? 2 : G.stepCost(w.arena, x, y, nx, ny);
        if (c == null || d + c > budget) continue;
        if (!dist.has(nk) || d + c < dist.get(nk)) { dist.set(nk, d + c); prev.set(nk, k); }
      }
    }
  }

  const waterTiles = (w) => { const out = []; w.arena.map.forEach((r, y) => [...r].forEach((c, x) => { if (["w", "~"].includes(c)) out.push([x, y]); })); return out; };
  // UW1 (cursor-underwater-spawn-spec, R-20261123-32): diveDeep is the sunken BD1 pocket when it exists; the helper
  // accepts those tiles now, the appear/summon test waits on BD1 (Decision 3).
  function diveDeepTiles(w) {
    const extra = Array.isArray(w.diveDeep) ? w.diveDeep : [];
    return extra.filter((at) => Array.isArray(at) && inside(w.arena, at[0], at[1]));
  }
  function wetCell(w, x, y) {
    if (!inside(w.arena, x, y)) return false;
    if (["w", "~"].includes(w.arena.map[y][x])) return true;
    return diveDeepTiles(w).some(([dx, dy]) => dx === x && dy === y);
  }
  function underwaterSpawnTiles(w, kind) {
    const open = (x, y) => !unitAt(w, x, y) && !wildAt(w, x, y);
    const pools = [], shallows = [];   // the Kraken's list is corner tiles, not pool tiles
    w.arena.map.forEach((r, y) => [...r].forEach((c, x) => {
      if (!open(x, y)) return;
      if (c === "~") pools.push([x, y]);
      else if (c === "w") shallows.push([x, y]);
    }));
    for (const [x, y] of diveDeepTiles(w)) {
      if (open(x, y) && !pools.some(([px, py]) => px === x && py === y)) pools.push([x, y]);
    }
    if (kind === "kraken") {   // a big body rises where all of it lies in water and some of it over a pool; water too small for that has no Kraken
      const seen = new Set();
      return pools.flatMap(([x, y]) => body(W.monsters[kind], 0, 0).map(([dx, dy]) => [x - dx, y - dy])).filter(([x, y]) => !seen.has(K(x, y)) && seen.add(K(x, y)) && lies(w, W.monsters[kind], x, y, (px, py) => wetCell(w, px, py)));
    }
    const edge = pools.filter(([x, y]) => DIRS.some(([dx, dy]) => w.arena.map[y + dy]?.[x + dx] === "w"));
    if (edge.length) return edge;
    return shallows;
  }
  function spawn(w, kind, at, reason, metadata = {}) {
    const def = W.monsters[kind]; w.spawnCounts ||= {};
    const serial = (w.spawnCounts[kind] || 0) + 1; w.spawnCounts[kind] = serial;
    const id = `wild-${kind}-${w.round}-${serial}`;
    const m = { id, kind, form: def.form, name: def.name, reason, born: w.round, ...metadata };
    if (def.form === "unit") Object.assign(m, { x: at[0], y: at[1], lf: def.lf, maxLF: def.lf, status: {}, ...(def.sprite ? { sprite: def.sprite } : {}), ...(def.size ? { size: { ...def.size } } : {}), ...(def.massive ? { massive: true } : {}) });
    if (kind === "gaia") { m.target = w.gaiaProvokedBy || null; w.gaiaInvoked = true; w.gaiaAwakeningPending = false; }
    if (kind === "moa") m.nest = at.slice();   // it marks its nest where it appears
    if (kind === "sasquatch") { m.home = at.slice(); m.traits = (def.traits || []).slice(); if (w.sasquatchId && !metadata.replica && !metadata.scenario && !metadata.summoned) m.individualId = w.sasquatchId; }   // its ground, its genius, and SQ4A persistent identity
    if (kind === "kraken") m.traits = (def.traits || []).slice();   // swimmer follows it into a tame (no drowning)
    if (def.form === "front") Object.assign(m, { x: at[0], y: at[1], strength: def.strength });
    if (def.form === "field") m.tiles = { [K(...at)]: 0 };
    w.wild.push(m);
    return { kind: "wildAppear", id, monster: kind, at, text: `${def.name} appears at (${at.join(",")}): ${reason}.` };
  }
  function summonMonster(world, kind, at, { summonerId = null, reason = "called by a Believer" } = {}) {
    const w = clone(world), def = W.monsters[kind];
    if (!def || def.form !== "unit") return { world: w, events: [], error: "Only unit-form monsters can be summoned." };
    if (!canAppear(w, kind)) return { world: w, events: [], error: "That monster is already present or the wild side is full." };
    const occupied = !Array.isArray(at) || unitAt(w, at[0], at[1]) || wildAt(w, at[0], at[1]);
    if (def.size) {   // a big body called onto a tile lies whichever way fits over it: in water for a swimmer, on open ground for a walker
      const room = Array.isArray(at) && body(def, 0, 0).map(([dx, dy]) => [at[0] - dx, at[1] - dy]).find(([x, y]) => lies(w, def, x, y, def.waterOnly ? (px, py) => wetCell(w, px, py) : undefined));
      if (!room) return { world: w, events: [], error: def.waterOnly ? `The ${def.name.toLowerCase()} must be called into water, with open water two tiles by two.` : `The ${def.name} needs open ground two tiles by two.` };
      at = room;
    } else if (def.waterOnly) {
      if (occupied || !wetCell(w, at[0], at[1]))
        return { world: w, events: [], error: `The ${def.name.toLowerCase()} must be called into water.` };
    } else if (occupied || !walkable(w, at[0], at[1])) {
      return { world: w, events: [], error: "Choose an open, walkable tile for the monster." };
    }
    const event = spawn(w, kind, at, reason, { summoned: true, summonerId, side: "wild" });
    return { world: w, events: [event] };
  }
  // L3 (bryophyte): a field somebody seeded. It is that fighter's, not the wild's, so no wild rule about slots or kinds counts it.
  const owned = (m) => m.form === "field" && m.owner != null;
  const active = (w, kind) => w.wild.find((m) => m.kind === kind && !owned(m));
  const canAppear = (w, kind) => W.monsters[kind]?.ready !== false && !active(w, kind) && w.wild.filter((m) => !owned(m)).length < W.rules.maxActive;   // ready: false waits for its art

  function edgeTileNear(w, [tx, ty], salt = null, kind = null) {
    // Anchored spawns (bait, Gaia's provoker: no salt) stay nearest by design.
    // Ambient spawns pass a kind salt and draw uniformly from eligible edge tiles (seeded).
    // A big kind (the Sasquatch, S1) passes its kind: its list is corners whose whole body lies on the land and touches the edge.
    let open = [];
    const h = w.arena.map.length, wd = w.arena.landW ?? w.arena.map[0].length;   // wilds spawn on the land, never the astral pocket
    for (let y = 0; y < h; y++) for (let x = 0; x < wd; x++) {
      if (x && y && x < wd - 1 && y < h - 1) continue;
      if (!walkable(w, x, y) || unitAt(w, x, y) || wildAt(w, x, y)) continue;
      open.push([x, y]);
    }
    const def = kind ? W.monsters[kind] : null;
    if (big(def)) { const seen = new Set();
      open = open.flatMap(([x, y]) => body(def, 0, 0).map(([dx, dy]) => [x - dx, y - dy])).filter(([x, y]) => !seen.has(K(x, y)) && seen.add(K(x, y)) && body(def, x, y).every(([px, py]) => px >= 0 && py >= 0 && px < wd && py < h) && lies(w, def, x, y)); }
    if (!open.length) return null;
    if (salt == null) {
      let best = null;
      for (const [x, y] of open) {
        const d = man(x, y, tx, ty);
        if (!best || d < best.d || (d === best.d && K(x, y) < K(...best.at))) best = { d, at: [x, y] };
      }
      return best && best.at;
    }
    return open[Math.floor(roll(w, salt, "edge") * open.length)];
  }
  function isFuel(w, x, y) {
    if (!inside(w.arena, x, y) || (w.wet[K(x, y)] ?? -1) >= w.round) return 0;
    if ((w.dams || []).includes(K(x, y)) || (w.gardens || []).includes(K(x, y))) return 0;
    if (mossAt(w, "sphagnum", x, y)) return 0;   // L2: sphagnum is waterlogged ground: fire cannot cross it
    const def = W.monsters.brushfire, o = objAt(w, x, y);
    if (o && !o.protected && def.objectFuel[o.material]) return def.objectFuel[o.material];
    const base = def.fuel[w.arena.map[y][x]] || 0;
    if (mossAt(w, "cushion", x, y)) return Math.max(base, 1);   // L2: a dry cushion tile is fuel
    return base;
  }

  // ── items ────────────────────────────────────────────────────────────────
  function useItem(world, item, at) {
    const w = clone(world), events = [{ kind: "item", item, at, text: `${W.items[item].name} used at (${(at || []).join(",")}).` }];
    if (item === "flare") {
      if (!isFuel(w, ...at)) events.push({ kind: "note", text: "Nothing there will burn." });
      else if (active(w, "brushfire")) { const f = active(w, "brushfire"); addTile(f, at[0], at[1]); events.push({ kind: "note", text: "The fire takes a new front." }); }
      else if (canAppear(w, "brushfire")) events.push(spawn(w, "brushfire", at, "a flare lands in dry fuel"));
    } else if (item === "bait") {
      w.bait.push({ x: at[0], y: at[1], untilRound: w.round + 2 });
      if (canAppear(w, "feralPig")) { const e = edgeTileNear(w, at); if (e) events.push(spawn(w, "feralPig", e, "drawn by the bait")); }
    } else if (item === "rainStick") {
      if (canAppear(w, "flashFlood")) {
        let best = null;
        w.arena.map.forEach((r, y) => [...r].forEach((_, x) => { if (x < (w.arena.landW ?? r.length) && walkable(w, x, y) && !unitAt(w, x, y)) { const hh = +w.arena.height[y][x]; if (!best || hh > best.h) best = { h: hh, at: [x, y] }; } }));
        if (best) events.push(spawn(w, "flashFlood", best.at, "a downpour gathers on the high ground"));
      }
    } else if (item === "waterCan") {
      for (const [dx, dy] of [[0, 0], ...DIRS]) {
        const x = at[0] + dx, y = at[1] + dy; if (!inside(w.arena, x, y)) continue;
        w.wet[K(x, y)] = w.round + 3;
        const f = active(w, "brushfire"); if (f && K(x, y) in f.tiles) { removeTile(f, x, y); events.push({ kind: "fireOut", at: [x, y], text: `Fire doused at (${x},${y}).` }); }
      }
    } else if (item === "dewJar" || item === "bluebellJar") {
      const x = at[0], y = at[1];
      if (inside(w.arena, x, y)) {
        w.wet[K(x, y)] = w.round + 3;
        const f = active(w, "brushfire"); if (f && K(x, y) in f.tiles) { removeTile(f, x, y); events.push({ kind: "fireOut", at: [x, y], text: `Fire doused at (${x},${y}).` }); }
      }
    } else if (item === "sweetBait" || item === "sunflowerJar" || item === "marigoldJar") {
      w.bait.push({ x: at[0], y: at[1], untilRound: w.round + 3 });
      if (canAppear(w, "feralPig")) { const e = edgeTileNear(w, at); if (e) events.push(spawn(w, "feralPig", e, "drawn by the bait")); }
    } else if (item === "borate") {
      const o = objAt(w, ...at) || null;
      const st = S.bridgeAt(w.arena, ...at);
      if (o) w.treated.push(o.id); if (st) w.treated.push(st.id);
      for (const m of w.wild.filter((m) => m.kind === "termites" && man(m.x, m.y, ...at) <= 1)) { m.fleeing = "borate"; }
    } else if (item === "noisemaker") {
      for (const m of w.wild.filter((m) => m.form === "unit" && man(m.x, m.y, ...at) <= 4)) m.fleeing = "startled";
    }
    return { world: w, events: events.concat(fleeing(w)) };
  }

  // ── telegraph (public intent, shown at round start) ─────────────────────
  const edible = (w) => (w.arena.objects || []).filter((o) => o.kind === "plant" && o.hp > 0 && !o.dead && !o.protected);
  // ── the food web (Wild Food Web W1, claude-wild-food-web-spec; Mala R-20261108-01) ──
  // A kind with `eats` hunts the wild kinds it lists before people (D1); prey runs from what eats it (scatter); a kill
  // leaves the hunter eating for rules.hunt.fedRounds rounds (D2). Wild-on-wild damage goes through hurtIn, the same
  // body hurtMonster uses. Grudges stay with the kinds that have them (the caterpillar, the Sasquatch): neither hunts.
  const HUNT = () => W.rules.hunt || {};
  const wildLive = (w) => w.wild.filter((x) => x.form === "unit" && !x.done && !x.fleeing && x.lf > 0);
  const eating = (w, m) => !!m.fed && w.round <= m.fed.until;
  const preyName = (kind) => W.monsters[kind].name.toLowerCase();
  const strikeOf = (def) => def.pounce ?? def.bite ?? def.peck ?? def.slam ?? def.ram ?? def.kick ?? def.nip ?? def.strike ?? def.sting ?? 0;
  const threatsTo = (w, m) => { const mine = W.monsters[m.kind]; return wildLive(w).filter((h) => h !== m && !eating(w, h)
    && (W.monsters[h.kind].eats?.[m.kind] || (mine.fears || []).includes(h.kind)) && apart(h, m) <= (HUNT().fearRange ?? 4)); };
  function huntFor(w, m) {
    const def = W.monsters[m.kind]; if (!def.eats || eating(w, m)) return null;
    // A meal out of reach must not displace an adjacent bite while held.
    const reach = wildHeld(m, w.round) ? 1 : (def.seekPrey ?? def.seekUnits ?? HUNT().seekRange ?? 6),   // seekPrey (W2): a kind that hunts farther than it bothers people (the flock)
      d = (p) => apart(p, m);
    const meals = wildLive(w).filter((p) => p !== m && def.eats[p.kind] && d(p) <= reach)
      .sort((a, b) => def.eats[b.kind] / d(b) - def.eats[a.kind] / d(a) || (a.id < b.id ? -1 : 1));
    for (const p of meals) {
      if (d(p) === 1) return { wild: p.id, tile: [m.x, m.y], at: [p.x, p.y], why: `the ${preyName(p.kind)}` };   // at: where the named thing is (the telegraph prints it); tile: where the hunter stops
      const r = route(w, [m.x, m.y], (x, y) => apart({ x, y, size: m.size }, p) === 1 && (big(m) || (!unitAt(w, x, y) && !wildAt(w, x, y))), 99, !!def.waterOnly, !!def.deepWater, m);
      if (r) return { wild: p.id, tile: r.path[r.path.length - 1], at: [p.x, p.y], why: `the ${preyName(p.kind)}` };
    }
    return null;
  }
  // ── the remains (Wild Food Web W4, spec 8; R-20261127-14, R-20261127-16) ──
  // A wild-vs-wild kill leaves remains on the prey's tile for remainsRounds rounds. The dog, and only the dog,
  // detours to fresh remains when huntFor finds no live prey (live prey first). The telegraph names them through
  // targetFor's `why`, like every other destination.
  // PD1: is the dog busy with remains (the W4 scavenge detour)? A busy dog refuses Pet.
  function scavenging(w, m) { const t = targetFor(w, m); return !!(t && t.remains); }
  function scavengeFor(w, m) {
    if (m.kind !== "wolf" || eating(w, m)) return null;
    const def = W.monsters[m.kind], d = (r) => man(r.x, r.y, m.x, m.y);
    const reach = wildHeld(m, w.round) ? 1 : (def.seekUnits ?? HUNT().seekRange ?? 6);
    const fresh = (w.remains || []).filter((r) => r.until >= w.round && d(r) <= reach)
      .sort((a, b) => d(a) - d(b) || (a.id < b.id ? -1 : 1));
    const r = fresh[0];
    if (!r) return null;
    if (d(r) <= 1) return { remains: r.id, tile: [m.x, m.y], at: [r.x, r.y], why: "the remains" };
    const rt = route(w, [m.x, m.y], (x, y) => man(x, y, r.x, r.y) === 1 && !unitAt(w, x, y) && !wildAt(w, x, y), 99, !!def.waterOnly, !!def.deepWater);
    return rt ? { remains: r.id, tile: rt.path[rt.path.length - 1], at: [r.x, r.y], why: "the remains" } : null;
  }
  // ── the pounce (Wild Food Web W3, spec 4.5) ──
  // The tiger leaps up to def.leap tiles onto open ground beside its target, over low things (height, a hedge, a bench, a planter:
  // anything of sight height 1 or less) but never across terrain that blocks movement (pool, tree, pillar) or a tall object (a tree).
  // Starting its phase in cover (turf or mulch, the tiles brushfire burns), it is "something" in the telegraph and its first pounce is ×ambushMul.
  const COVER = [",", "m"];
  const inCover = (w, m) => COVER.includes(w.arena.map[m.y]?.[m.x]);
  function leapTo(w, m, at) {
    const def = W.monsters[m.kind];
    const clear = ([x, y]) => { const n = Math.max(Math.abs(x - m.x), Math.abs(y - m.y));
      for (let i = 1; i <= n; i++) { const cx = Math.round(m.x + (x - m.x) * i / n), cy = Math.round(m.y + (y - m.y) * i / n), o = objAt(w, cx, cy);
        if (!inside(w.arena, cx, cy) || D.terrain[w.arena.map[cy][cx]].blocksMove || (o && (o.sightHeight || 0) > 1)) return false; }
      return true; };
    return DIRS.map(([dx, dy]) => [at[0] + dx, at[1] + dy]).filter(([x, y]) => man(x, y, m.x, m.y) <= def.leap && walkable(w, x, y) && !unitAt(w, x, y) && !wildAt(w, x, y) && clear([x, y]))
      .sort((a, b) => man(a[0], a[1], m.x, m.y) - man(b[0], b[1], m.x, m.y) || (K(...a) < K(...b) ? -1 : 1))[0] || null;
  }
  // W1: a hunter choosing among bodies prefers a side's covered unit (Spirit's Protect signal) when it is
  // no more than 2 tiles farther than the nearest body. Returns the covered unit, else null (the caller
  // keeps its nearest-body pick). Wolves, tigers, Gaia's earthworker branch, bait, grudges and nest rules
  // never call this — they keep their own rule (R-20261222-62; T-W1c).
  function preferCovered(w, m, sorted) {
    const near = sorted[0];
    if (!near) return null;
    const dn = apart(near, m);   // edge to edge: the Kraken is two tiles wide
    const cov = sorted.find((u) => u.covered && apart(u, m) <= dn + 2);
    return cov && cov !== near ? cov : null;
  }
  function targetFor(w, m) {
    const def = W.monsters[m.kind];
    if (eating(w, m)) return null;
    { const h = huntFor(w, m); if (h) return h; }
    { const s = scavengeFor(w, m); if (s) return s; }   // W4: live prey first; the dog detours to remains only with no hunt on
    if (m.kind === "gaia") {
      let unit = living(w).find(u => u.id === m.target && !isGaia(u));
      if (!unit) unit = prey(w).slice().sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1))[0];
      return unit ? { unit: unit.id, tile: [unit.x, unit.y], why: unit.id === m.target ? "the earthworker" : "the nearest body" } : null;
    }
    if (m.kind === "feralPig") {
      const bait = w.bait.find((b) => b.untilRound >= w.round && man(b.x, b.y, m.x, m.y) <= def.baitRange);
      if (bait) return { tile: [bait.x, bait.y], why: "the bait" };
      const bodies = prey(w).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, bodies);
      if (cov) { const rc = route(w, [m.x, m.y], (x, y) => { const u = unitAt(w, x, y); return !!u && u.id === cov.id; }); if (rc) return { unit: cov.id, tile: rc.path[rc.path.length - 1], why: "the straggler", coveredPick: true }; }
      const r = route(w, [m.x, m.y], (x, y) => { const u = unitAt(w, x, y); return !!u && !isGaia(u); });
      return r ? { unit: unitAt(w, ...r.path[r.path.length - 1]).id, tile: r.path[r.path.length - 1], why: "the nearest body" } : null;
    }
    if (m.kind === "nettleCaterpillar") {
      if (m.curled) return null;                                         // curled up: it goes nowhere
      const foe = m.hostile && living(w).find((u) => u.id === m.hostile.target && !isGaia(u));
      if (foe) return { unit: foe.id, tile: [foe.x, foe.y], why: "whoever hurt it" };
      const walking = living(w).filter((u) => !isGaia(u) && u.plant && man(u.x, u.y, m.x, m.y) <= def.seekPlants).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1))[0];
      if (walking) return { unit: walking.id, tile: [walking.x, walking.y], why: "the plant that walks" };
      const plants = edible(w).filter((o) => man(o.x, o.y, m.x, m.y) <= def.seekPlants);
      plants.sort((a, b) => (def.hosts.includes(b.type) - def.hosts.includes(a.type)) || man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      return plants.length ? { object: plants[0].id, tile: [plants[0].x, plants[0].y], why: VR.label(plants[0]) } : null;
    }
    if (m.kind === "ducks") {   // the nearest body within reach, else home to the water
      const sorted = prey(w).filter((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, sorted);
      if (cov) return { unit: cov.id, tile: [cov.x, cov.y], why: "the straggler", coveredPick: true };
      const u = sorted[0];
      if (u) return { unit: u.id, tile: [u.x, u.y], why: "the nearest body" };
      const water = waterTiles(w).filter(([x, y]) => man(x, y, m.x, m.y) <= def.seekWater && !(x === m.x && y === m.y)).sort((a, b) => man(a[0], a[1], m.x, m.y) - man(b[0], b[1], m.x, m.y))[0];
      return water ? { tile: water, why: "the water" } : null;
    }
    if (m.kind === "porgy") {   // the nearest body it can swim to (a water tile beside it), else drift to nearby water
      const wet = (x, y) => ["w", "~"].includes(w.arena.map[y]?.[x]);
      const open = ([x, y]) => inside(w.arena, x, y) && !unitAt(w, x, y) && !wildAt(w, x, y);
      const sorted = prey(w).filter((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, sorted);
      for (const [u, why, cp] of (cov ? [[cov, "the straggler", true]] : []).concat([[sorted[0], "the nearest body", false]])) {
        if (!u) continue;
        if (wet(u.x, u.y)) return { unit: u.id, tile: [u.x, u.y], why, ...(cp ? { coveredPick: true } : {}) };
        const shore = DIRS.map(([dx, dy]) => [u.x + dx, u.y + dy]).filter(([x, y]) => wet(x, y) && open([x, y])).sort((a, b) => man(a[0], a[1], m.x, m.y) - man(b[0], b[1], m.x, m.y))[0];
        if (shore) return { unit: u.id, tile: shore, at: [u.x, u.y], why, ...(cp ? { coveredPick: true } : {}) };
      }
      const drift = waterTiles(w).filter(([x, y]) => !(x === m.x && y === m.y) && open([x, y]) && man(x, y, m.x, m.y) <= def.move * 3).sort((a, b) => man(a[0], a[1], m.x, m.y) - man(b[0], b[1], m.x, m.y))[0];
      return drift ? { tile: drift, why: "open water" } : null;
    }
    if (m.kind === "kraken") {   // the porgy's hunt at kraken scale: the nearest body it can lie beside, else drift the deep
      const d = (u) => apart(u, m);
      const sorted = prey(w).filter((u) => d(u) <= def.seekUnits).sort((a, b) => d(a) - d(b) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, sorted);
      for (const u of cov ? [cov, ...sorted.filter((x) => x !== cov)] : sorted) {
        const why = u === cov ? "the straggler" : "the nearest body";
        const cp = u === cov ? { coveredPick: true } : {};
        if (d(u) === 1) return { unit: u.id, tile: [m.x, m.y], at: [u.x, u.y], why, ...cp };   // already beside it: it stays and slams
        const r = route(w, [m.x, m.y], (x, y) => apart({ x, y, size: m.size }, u) === 1, 99, true, true, m);
        if (r) return { unit: u.id, tile: r.path[r.path.length - 1], at: [u.x, u.y], why, ...cp };
      }
      const drift = waterTiles(w).filter(([x, y]) => !(x === m.x && y === m.y) && lies(w, m, x, y) && man(x, y, m.x, m.y) <= def.move * 3).sort((a, b) => man(a[0], a[1], m.x, m.y) - man(b[0], b[1], m.x, m.y))[0];
      return drift ? { tile: drift, why: "the deep water" } : null;
    }
    if (m.kind === "chicken") {   // W2: no pest in reach (huntFor above), it pecks at a body that comes close; else it scratches about
      const sorted = prey(w).filter((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, sorted);
      if (cov) return { unit: cov.id, tile: [cov.x, cov.y], why: "the straggler", coveredPick: true };
      const u = sorted[0];
      return u ? { unit: u.id, tile: [u.x, u.y], why: "the nearest body" } : null;
    }
    if (m.kind === "wolf" || m.kind === "tiger") {   // the straggler (the tiger takes the dog's rule when no prey is near, spec 5): fewest of its own side within 2, then nearest
      const near = (u) => living(w).filter((v) => v.id !== u.id && v.side === u.side && man(v.x, v.y, u.x, u.y) <= 2).length;
      const u = prey(w).filter((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits).sort((a, b) => near(a) - near(b) || man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1))[0];
      return u ? { unit: u.id, tile: [u.x, u.y], why: "the straggler" } : null;
    }
    if (m.kind === "moa") {   // anyone inside the nest circle; else back to the nest
      const nest = m.nest || [m.x, m.y];
      const u = prey(w).filter((u) => man(u.x, u.y, nest[0], nest[1]) <= def.nestRadius).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1))[0];
      if (u) return { unit: u.id, tile: [u.x, u.y], why: "the intruder at its nest" };
      return m.x === nest[0] && m.y === nest[1] ? null : { tile: nest.slice(), why: "its nest" };
    }
    if (m.kind === "sasquatch") {   // docile until provoked: hurt, or an intruder on its home ground
      // Two by two (S1): it heads for the corner where its body lies beside the one it wants, as the Kraken does; beside them already, it stays and slams.
      const go = (u, why) => { if (!big(m) || apart(u, m) <= 1) return { unit: u.id, tile: [u.x, u.y], why };
        const r = route(w, [m.x, m.y], (x, y) => apart({ x, y, size: m.size }, u) === 1, 99, false, false, m);
        return { unit: u.id, tile: r ? r.path[r.path.length - 1] : [u.x, u.y], at: [u.x, u.y], why }; };
      const grudge = m.provoked && living(w).find((u) => u.id === m.target);   // the one who tried to collar it, wherever they go
      if (grudge) return go(grudge, "the one who tried to tame it");
      const home = m.home || [m.x, m.y], hurt = m.lf < m.maxLF;
      const near = (u) => apart(u, m);
      const intruder = prey(w).filter((u) => man(u.x, u.y, home[0], home[1]) <= def.territory).sort((a, b) => near(a) - near(b) || (a.id < b.id ? -1 : 1))[0];
      if (hurt || intruder) {
        const u = intruder || prey(w).filter((v) => near(v) <= def.seekUnits).sort((a, b) => near(a) - near(b) || (a.id < b.id ? -1 : 1))[0];
        if (u) return go(u, intruder ? "the intruder on its ground" : "the one that hurt it");
      }
      return m.x === home[0] && m.y === home[1] ? null : { tile: home.slice(), why: "its ground" };
    }
    if (m.kind === "termites") {
      const wood = (w.arena.objects || []).filter((o) => o.material === "wood" && !o.protected && !w.treated.includes(o.id) && man(o.x, o.y, m.x, m.y) <= def.seekWood);
      wood.sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      if (wood.length) return { object: wood[0].id, tile: [wood[0].x, wood[0].y], why: "wood" };
      const sorted = prey(w).filter((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits).sort((a, b) => man(a.x, a.y, m.x, m.y) - man(b.x, b.y, m.x, m.y) || (a.id < b.id ? -1 : 1));
      const cov = preferCovered(w, m, sorted);
      if (cov) return { unit: cov.id, tile: [cov.x, cov.y], why: "the straggler", coveredPick: true };
      const u = sorted[0];
      return u ? { unit: u.id, tile: [u.x, u.y], why: "the nearest body" } : null;
    }
    return null;
  }
  // R-20261219-59. A wild unit acts in the environment phase. A wild turn spent eating still counts. Birth and capture skip
  // the turn, but the round still passes. As in engine/conditions.js, a tangle includes its expiry turn, a root
  // or lock excludes it, and a wrap names one turn. Reading a tell never consumes a turn.
  function wildHeld(m, round) {
    const s = m.status, n = (m.ownerTurns || 0) + 1;
    if (s?.wrapped?.forTurn === n || s?.rooted?.expiresAt > n || s?.lockMove?.expiresAt > n) return true;
    const e = s?.entangled;
    const live = e?.wildUntil != null ? e.wildUntil >= round : e?.expiresAt >= n;
    const cut = typeof e === "number" ? e : live ? e.lostMove : 0;
    return cut > 0 && cut >= W.monsters[m.kind].move;
  }
  function ageWildHolds(m, round, acted) {
    const s = m.status;
    // Overgrowth uses rounds, even during the birth round or a capture chant.
    if (s?.entangled?.wildUntil <= round) {
      // Recheck the pig's injury on release. A past scare or skittish roll never carries forward.
      if (s.entangled.strained && !m.fleeing && !m.done) pigFlight(m);
      delete s.entangled;
    }
    if (!acted || !s || !(s.wrapped || s.rooted || s.lockMove || (s.entangled && s.entangled.wildUntil == null))) return;
    const n = m.ownerTurns = (m.ownerTurns || 0) + 1;
    if (s.wrapped?.forTurn <= n) delete s.wrapped;
    if (s.rooted?.expiresAt <= n + 1) delete s.rooted;
    if (s.lockMove?.expiresAt <= n + 1) delete s.lockMove;
    if (typeof s.entangled === "number" || s.entangled?.expiresAt <= n) delete s.entangled;
  }
  function telegraph(w) {
    return w.wild.map((m) => {
      const def = W.monsters[m.kind];
      if (m.form === "unit" && eating(w, m)) return { id: m.id, kind: m.kind, tiles: [], text: `${def.name} is eating.` };
      if (m.form === "unit" && wildHeld(m, w.round)) {
        if (def.leap && inCover(w, m)) return { id: m.id, kind: m.kind, hidden: true, tiles: [], text: "Something in the grass is held in place." };
        return { id: m.id, kind: m.kind, tiles: [], text: `${def.name} is held in place.` };
      }
      if (m.form === "unit" && def.leap && inCover(w, m)) { const t = targetFor(w, m); return { id: m.id, kind: m.kind, hidden: true, tiles: t ? [t.tile] : [], text: t ? `Something moves in the grass, heading for ${t.why} at (${(t.at || t.tile).join(",")}).` : "Something moves in the grass." }; }   // W3: the ambusher in cover has no name
      if (m.form === "unit") { const t = targetFor(w, m); return { id: m.id, kind: m.kind, tiles: t ? [t.tile] : [], text: t ? (t.coveredPick ? `${def.name}'s eyes settle on the one at the back.` : `${def.name} is heading for ${t.why} at (${(t.at || t.tile).join(",")}).`) : `${def.name} is wandering.`, ...(t?.coveredPick ? { why: t.why } : {}) }; }
      if (m.form === "front") { const path = floodPath(w, m); return { id: m.id, kind: m.kind, tiles: path, text: `${def.name} will run ${path.length} tile${path.length === 1 ? "" : "s"} downhill.` }; }
      const front = frontier(w, m); return { id: m.id, kind: m.kind, tiles: front.map((f) => f.at), text: `${def.name} can spread to ${front.length} tile${front.length === 1 ? "" : "s"}.` };
    });
  }

  // ── behaviours ───────────────────────────────────────────────────────────
  // TS-01 listed-site (wild shoves incl. flood push): a big awakened body moves whole or braces. Mirrors battle-side footOpen: anchor pre-checked by the caller, the rest of the w×h block must be walkable with no other unit or wild. (Wild space has no barriers, same as single-tile pushes today.)
  const footFits = (w, u, nx, ny) => {
    const sw = u.size?.w || 1, sh = u.size?.h || 1;
    for (let dy = 0; dy < sh; dy++) for (let dx = 0; dx < sw; dx++) {
      if (!dx && !dy) continue;
      const occ = unitAt(w, nx + dx, ny + dy);
      if (!walkable(w, nx + dx, ny + dy) || wildAt(w, nx + dx, ny + dy) || (occ && occ.id !== u.id)) return false;
    }
    return true;
  };
  function damageUnit(w, u, dmg, channel, from, events, push = 0, text = "", sourceKind = null, sourceId = null) {
    if (dmg > 0 && (u.traits || []).includes("denseMuscle") && channel !== "albedo") { dmg = Math.round(dmg * 0.8); text = `${text} Dense muscle turns some of it.`; }   // wild-side Dense Muscle (no piercing quality out here; albedo still punches through)
    u.lf = Math.max(0, u.lf - dmg); if (u.lf === 0) u.defeated = true;
    let pushTo = null; const stood = [u.x, u.y];
    if (push && !u.defeated) {
      const dx = Math.sign(u.x - from[0]), dy = Math.sign(u.y - from[1]);
      const [sx, sy] = Math.abs(u.x - from[0]) >= Math.abs(u.y - from[1]) ? [dx, 0] : [0, dy];
      const nx = u.x + sx * push, ny = u.y + sy * push;
      const there = unitAt(w, nx, ny);
      if ((walkable(w, nx, ny) || u.waterOnly) && (!there || (big(u) && there.id === u.id)) && !wildAt(w, nx, ny)) {
        if (big(u) && !(u.waterOnly ? lies(w, u, nx, ny) : footFits(w, u, nx, ny))) text = `${text} ${u.name || u.id} braces: its whole body would not fit at (${nx},${ny}).`;
        else { u.x = nx; u.y = ny; pushTo = [nx, ny]; }
      }
    }
    events.push({ kind: "wildHit", actor: sourceId, target: u.id, from: from.slice(), damage: dmg, channel, push: pushTo, ...(pushTo ? { stood } : {}), sourceKind, ...(W.monsters[sourceKind] ? { monster: W.monsters[sourceKind].name } : {}), text: (pushTo ? `${text} ${u.name || u.id} is pushed to (${pushTo.join(",")}).` : text.replace(/:$/, ".")).trim() });   // no amount here: `damage` is before protection, and the engine's own hit line says what was lost
  }

  // Prey within fear range of something that eats it moves away, as far as its move allows; cornered (no step farther away), it acts as usual.
  function scatter(w, m, events) {
    const def = W.monsters[m.kind], threats = threatsTo(w, m); if (!threats.length || m.curled) return false;
    const gap = (x, y) => Math.min(...threats.map((h) => apart(h, { x, y, size: m.size })));
    const wet = (x, y) => ["w", "~"].includes(w.arena.map[y]?.[x]);
    const from = [m.x, m.y]; let budget = def.move, moved = false;
    for (;;) {
      const opts = DIRS.map(([dx, dy]) => [m.x + dx, m.y + dy]).filter(([x, y]) => inside(w.arena, x, y) && (big(m) ? lies(w, m, x, y) : !unitAt(w, x, y) && !wildAt(w, x, y))
        && (def.waterOnly ? wet(x, y) : walkable(w, x, y)) && gap(x, y) > gap(m.x, m.y))
        .map(([x, y]) => ({ x, y, c: def.deepWater && w.arena.map[y]?.[x] === "~" ? 2 : G.stepCost(w.arena, m.x, m.y, x, y) }))
        .filter((o) => o.c != null && o.c <= budget).sort((a, b) => gap(b.x, b.y) - gap(a.x, a.y) || (K(a.x, a.y) < K(b.x, b.y) ? -1 : 1));
      if (!opts.length) break;
      budget -= opts[0].c; m.x = opts[0].x; m.y = opts[0].y; moved = true;
    }
    if (!moved) return false;
    const near = threats.slice().sort((a, b) => man(a.x, a.y, from[0], from[1]) - man(b.x, b.y, from[0], from[1]))[0];
    events.push({ kind: "wildMove", id: m.id, from, to: [m.x, m.y], target: null, targetTile: [m.x, m.y], text: `${def.name} moves to (${m.x},${m.y}).` },   // the walk the battle screen animates (ui.js reads wildMove from/to)
      { kind: "wildScatter", id: m.id, from, to: [m.x, m.y], threat: near.id, text: `${def.name} scatters from the ${preyName(near.kind)}.` });
    return true;
  }
  function actUnit(w, m, events) {
    if (m.fed) { if (eating(w, m)) return; delete m.fed; }   // a fed hunter rests on its kill (D2), then hunts again
    if (w.remains?.some((r) => r.until < w.round)) w.remains = w.remains.filter((r) => r.until >= w.round);   // W4: stale remains stop drawing scavengers
    const held = wildHeld(m, w.round);
    if (!held && scatter(w, m, events)) return;
    const def = W.monsters[m.kind], t = targetFor(w, m), fromCover = !!def.leap && inCover(w, m);
    let leapt = false, amb = 1;
    if (!held && def.leap && t) {   // W3: the pounce. From up to `leap` tiles it lands beside its target instead of walking
      const tgt = t.wild ? w.wild.find((x) => x.id === t.wild && !x.done && x.lf > 0) : living(w).find((u) => u.id === t.unit);
      const distance = tgt && man(tgt.x, tgt.y, m.x, m.y);
      const land = distance > 1 && distance <= def.leap ? leapTo(w, m, [tgt.x, tgt.y]) : null;
      if (land) {
        const from = [m.x, m.y]; m.x = land[0]; m.y = land[1]; leapt = true;
        if (fromCover && !m.ambushed) { amb = def.ambushMul || 1; m.ambushed = true; }
        events.push({ kind: "wildPounce", id: m.id, from, to: land.slice(), target: tgt.id, tiles: [land.slice(), [tgt.x, tgt.y]],
          text: `${fromCover ? `${def.name} bursts from the grass and pounces` : `${def.name} pounces`} to (${land.join(",")})${amb > 1 ? ": an ambush, ×" + amb : ""}.` });
      }
    }
    if (m.kind === "nettleCaterpillar") {
      m.curled = m.lf <= def.curlBelow * m.maxLF;
      if (m.hostile && (w.round > m.hostile.until || !living(w).some((u) => u.id === m.hostile.target))) { delete m.hostile; events.push({ kind: "wildCalm", id: m.id, text: "The caterpillar settles and goes back to feeding." }); }
      const foe = !m.curled && m.hostile && living(w).find((u) => u.id === m.hostile.target && !isGaia(u));
      if (foe && man(foe.x, foe.y, m.x, m.y) > 1 && man(foe.x, foe.y, m.x, m.y) <= def.spitRange) {   // hostile and in range: it spits instead of closing
        damageUnit(w, foe, def.spit, def.channel, [m.x, m.y], events, 0, "The caterpillar spits:", m.kind, m.id);
        events[events.length - 1].ranged = true;                        // not contact: no poison
        return;
      }
      if (!t) {   // nothing to walk to (or curled): it still stings whatever is beside it
        const near = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).filter(Boolean).sort((a, b) => (a.id < b.id ? -1 : 1));
        for (const v of m.curled ? near : near.slice(0, 1)) {
          damageUnit(w, v, def.sting, def.channel, [m.x, m.y], events, 0, m.curled ? "Curled tight, its spines burst outward:" : "The caterpillar rears and stings:", m.kind, m.id);
          if (m.curled) events[events.length - 1].burst = true;   // an area: it hits everyone beside it
        }
        return;
      }
    }
    if (!t) return;
    const goal = (x, y) => x === t.tile[0] && y === t.tile[1];
    const r = held || leapt ? null : route(w, [m.x, m.y], goal, 99, !!def.waterOnly, !!def.deepWater, m);
    if (r) {
      const from = [m.x, m.y];
      let budget = def.move, steps = 0;
      for (const [x, y] of r.path.slice(1)) {
        if (goal(x, y) && !big(m) && (unitAt(w, x, y) || objAt(w, x, y)?.blocksMove)) break;    // stop adjacent to a body or solid wood
        const c = def.deepWater && w.arena.map[y]?.[x] === "~" ? 2 : G.stepCost(w.arena, m.x, m.y, x, y) ?? 99; if (c > budget) break;
        budget -= c; m.x = x; m.y = y; steps++;
        if (m.kind === "feralPig" && def.rootsTo[w.arena.map[y][x]]) {
          const ch = def.rootsTo[w.arena.map[y][x]];
          w.arena.map = w.arena.map.map((row, yy) => (yy === y ? row.slice(0, x) + ch + row.slice(x + 1) : row));
          w.disturbed = (w.disturbed || 0) + 1;
        }
        if (goal(x, y)) break;
      }
      if (steps) events.push({ kind: "wildMove", id: m.id, from, to: [m.x, m.y], target: t.unit || t.wild || null, targetTile: t.tile.slice(), text: `${def.name} moves to (${m.x},${m.y}).` });
    }
    if (t.wild) {   // the hunt: one blow at the prey beside it (its own attack × preyMul), and a kill means a meal
      const p = w.wild.find((x) => x.id === t.wild && !x.done && x.lf > 0);
      if (p && apart(p, m) === 1) {
        const amount = Math.round(strikeOf(def) * (HUNT().preyMul ?? 2) * amb);
        events.push({ kind: "wildHunt", id: m.id, target: p.id, tiles: [[p.x, p.y]], text: `${def.name} goes for the ${preyName(p.kind)}.` });
        hurtIn(w, p, amount, null, events);
        if (p.done) {
          m.fed = { until: w.round + (HUNT().fedRounds ?? 2), on: p.kind }; events.push({ kind: "wildFed", id: m.id, text: `${def.name} is eating.` });
          (w.remains ||= []).push({ id: "r" + w.round + "-" + p.id, kind: p.kind, x: p.x, y: p.y, until: w.round + (HUNT().remainsRounds ?? 2) });   // W4: the kill leaves remains for scavengers (R-20261127-14)
        }
      }
      return;
    }
    if (t.remains) {   // W4: scavenging (R-20261127-14). On the remains, eat; still walking there, keep quiet: no bite this round
      const r = (w.remains || []).find((x) => x.id === t.remains);
      if (r && r.until >= w.round && man(m.x, m.y, r.x, r.y) <= 1) {
        w.remains = (w.remains || []).filter((x) => x !== r);
        events.push({ kind: "wildScavenge", id: m.id, tiles: [[r.x, r.y]], text: `${def.name} scavenges the remains.` });
      }
      return;
    }
    // act on whatever is in reach
    if (m.kind === "feralPig") {
      const victim = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];
      if (victim) {
        damageUnit(w, victim, def.ram, def.channel, [m.x, m.y], events, def.knockback, "The pig rams:", m.kind, m.id);
        m.rams = (m.rams || 0) + 1;
        if (roll(w, m.id, "bolt") < def.skittish) m.fleeing = "bolted after ramming";
      }
    }
    if (m.kind === "nettleCaterpillar") {
      const plant = t.object && [[0, 0], ...DIRS].map(([dx, dy]) => objAt(w, m.x + dx, m.y + dy)).find((o) => o && o.id === t.object);
      if (plant) { const r2 = VR.damageObject(w.arena, plant.id, def.eat, { from: [m.x, m.y] }); w.arena = r2.arena; events.push({ kind: "wildEat", id: m.id, object: plant.id, text: `The caterpillar strips the ${VR.label(plant)}.` }, ...r2.events); }
      // It does not hunt, but whatever is beside it meets the spines: the walking plant it came for first, else one neighbour.
      const victim = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];
      if (victim) damageUnit(w, victim, def.sting, def.channel, [m.x, m.y], events, 0, victim.id === t.unit ? "The caterpillar bites into the walking plant:" : "The caterpillar rears and stings:", m.kind, m.id);
    }
    if (m.kind === "termites") {
      const wood = [[0, 0], ...DIRS].map(([dx, dy]) => objAt(w, m.x + dx, m.y + dy)).find((o) => o && o.material === "wood" && !o.protected && !w.treated.includes(o.id));
      const bridge = [[0, 0], ...DIRS].map(([dx, dy]) => S.bridgeAt(w.arena, m.x + dx, m.y + dy)).find((b) => b && !w.treated.includes(b.id));
      if (wood) { const r2 = VR.damageObject(w.arena, wood.id, def.eat, { from: [m.x, m.y] }); w.arena = r2.arena; events.push({ kind: "wildEat", id: m.id, object: wood.id, text: `Termites eat into ${VR.label(wood)}.` }, ...r2.events); }
      else if (bridge) { const t2 = bridge.tiles[0]; const r3 = S.groundImpact(w.arena, [[t2.x, t2.y]], def.eat, {}); w.arena = r3.arena; events.push({ kind: "wildEat", id: m.id, text: "Termites eat into the bridge." }, ...r3.events); }
      else { const v = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).find(Boolean); if (v) damageUnit(w, v, def.bite, def.channel, [m.x, m.y], events, 0, "Termites bite:", m.kind, m.id); }
    }
    if (["ducks", "chicken", "wolf", "moa", "porgy"].includes(m.kind)) {   // Muse-2's wild types: one blow at whoever is beside it, its target first
      const hit = { ducks: [def.peck, "The ducks peck:"], chicken: [def.peck, "The chickens peck:"], wolf: [def.bite, "The Pariah Dog bites:"], moa: [def.kick, "The moa kicks:"], porgy: [def.nip, "The porgy nips:"] }[m.kind];
      const victim = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];
      if (victim) { damageUnit(w, victim, hit[0], def.channel, [m.x, m.y], events, 0, hit[1], m.kind, m.id); if (def.skittish && roll(w, m.id, "bolt:" + w.round) < def.skittish) m.fleeing = "bolted after biting"; }
    }
    if (m.kind === "tiger") {   // W3: a pounce, or a bite when it is already beside its target; ×ambushMul on the first pounce from cover
      const victim = DIRS.map(([dx, dy]) => biteAt(w, m.x + dx, m.y + dy)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];
      if (victim) { damageUnit(w, victim, Math.round(def.pounce * amb), def.channel, [m.x, m.y], events, 0, leapt ? (amb > 1 ? `The tiger pounces from cover (ambush ×${amb}):` : "The tiger pounces:") : "The tiger bites:", m.kind, m.id); if (amb > 1) events[events.length - 1].unseen = true; }   // the telegraph only said something moves in the grass
    }
    if (m.kind === "kraken") {
      const victim = ringOf(m).map(([x, y]) => biteAt(w, x, y)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];   // anyone beside any of its tiles
      if (victim) damageUnit(w, victim, def.slam, def.channel, nearest(m, victim.x, victim.y), events, def.knockback, "The kraken slams:", m.kind, m.id);
    }
    if (m.kind === "gaia") {
      const victim = unitAt(w, ...t.tile);
      if (victim && man(m.x, m.y, victim.x, victim.y) === 1)
        damageUnit(w, victim, def.strike, def.channel, [m.x, m.y], events, def.knockback, "Gaia's ground-shaking strike:", m.kind, m.id);
    }
    if (m.kind === "sasquatch" && t.unit) {   // never flees (skittish 0): running afoul of it is harrowing; walking home it lets bystanders be
      // The wild student (claude-sasquatch-remainder-spec S3, D1 R-20261129-33, option A R-20261221-16): a technique it learned by
      // watching replaces the slam, at its own range, potency and damage type, at most once every 2 rounds, never an ultimate, and
      // no ΦF (wild units have none). It lands as a wild hit, so delivery counters (a basin, a reaction) and line of fire do not apply.
      const foe = living(w).find((u) => u.id === t.unit);
      const ready = (m.learnedUseRound == null || w.round - m.learnedUseRound >= 2) && !(m.status?.soothed?.wildUntil >= w.round);   // a soothed one holds its attack (engine.js runWildEnvironment), so it does not throw either
      const tech = foe && ready && (m.learned || []).map((id) => [id, (w.techniques || {})[id]])
        .find(([, d]) => d && d.tier !== "ultimate" && d.target === "enemy" && d.potency > 0 && man(foe.x, foe.y, ...nearest(m, foe.x, foe.y)) <= d.range);
      if (tech) {
        const [id, d] = tech;
        m.learnedUseRound = w.round;
        events.push({ kind: "wildTechnique", id: m.id, ability: id, target: foe.id, tiles: [nearest(m, foe.x, foe.y), [foe.x, foe.y]],
          text: `The Sasquatch uses ${d.name} — it learned that by watching.` });   // a genius learns from any caster it sees, foe or friend
        damageUnit(w, foe, d.potency, d.damageType, nearest(m, foe.x, foe.y), events, 0, `${d.name}:`, m.kind, m.id);
        return;
      }
      const victim = ringOf(m).map(([x, y]) => biteAt(w, x, y)).filter(Boolean).sort((a, b) => (a.id === t.unit ? -1 : b.id === t.unit ? 1 : a.id < b.id ? -1 : 1))[0];   // anyone beside any of its tiles (S1)
      const dense = (m.traits || []).includes("denseMuscle");
      if (victim) damageUnit(w, victim, def.strike * (dense ? 2 : 1), def.channel, nearest(m, victim.x, victim.y), events, def.knockback, dense ? "The Sasquatch slams (dense muscle ×2):" : "The Sasquatch slams:", m.kind, m.id);
    }
  }

  // Gaia's Spring Rise: a flood front on a named tile. Refused, with the world untouched, when one runs already, the wild
  // side is full or the water has nowhere to go.
  function startFlood(world, at, reason) {
    const w = clone(world), no = (error) => ({ world, events: [], error });
    if (active(w, "flashFlood")) return no("A flash flood is already running.");
    if (!canAppear(w, "flashFlood")) return no("The wild side is full: no flood can start.");
    if (!floodPath(w, { x: at[0], y: at[1] }).length) return no("The water has nowhere to run from there.");
    const ev = spawn(w, "flashFlood", at, reason);
    return { world: w, events: [ev] };
  }
  // Dragon fire is cast directly, like Gaia's Reclamation (R-20261221-28).
  // A full wild side stops ordinary arrivals and items. The Dragon creates or extends one field.
  function igniteFuel(world, tiles, reason) {
    const w = clone(world), events = [], added = [];
    let field = active(w, "brushfire");
    for (const [x, y] of tiles) {
      if (!isFuel(w, x, y) || (field && K(x, y) in field.tiles)) continue;
      if (!field) {
        events.push(spawn(w, "brushfire", [x, y], reason));
        field = active(w, "brushfire");
      } else {
        addTile(field, x, y);
        added.push([x, y]);
      }
    }
    if (added.length) events.push({ kind: "note", tiles: added, text: "The fire takes a new front." });
    return { world: w, events };
  }

  // Gaia's Reclamation: creeper on these tiles, in the field that is there or a new one.
  function overgrow(world, tiles, reason) {
    const w = clone(world), events = [], on = (x, y) => w.wild.some((m) => m.kind === "creeper" && K(x, y) in m.tiles);
    for (const [x, y] of tiles) {
      if (on(x, y)) continue;
      const f = active(w, "creeper");
      if (f) { addTile(f, x, y); events.push({ kind: "creeperGrow", at: [x, y], text: `Creeper grows onto (${x},${y}).` }); }
      else events.push(spawn(w, "creeper", [x, y], reason));
    }
    return { world: w, events };
  }

  function floodPath(w, m) {
    const def = W.monsters.flashFlood, path = []; let x = m.x, y = m.y;
    for (let i = 0; i < def.stepsPerRound; i++) {
      const h = +w.arena.height[y][x];
      const opts = DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => inside(w.arena, nx, ny) && walkable(w, nx, ny) && +w.arena.height[ny][nx] <= h && !path.some((p) => p[0] === nx && p[1] === ny) && !(nx === m.x && ny === m.y));
      if (!opts.length) break;
      opts.sort((a, b) => (+w.arena.height[a[1]][a[0]]) - (+w.arena.height[b[1]][b[0]]) || (K(...a) < K(...b) ? -1 : 1));
      [x, y] = opts[0]; path.push([x, y]);
      if ((w.gardens || []).includes(K(x,y))) break;
      if ((w.drains || []).includes(K(x,y))) break;   // graded drainage routes the front no further
    }
    return path;
  }
  function actFlood(w, m, events) {
    const def = W.monsters.flashFlood, path = floodPath(w, m);
    if (!path.length) { m.done = "nowhere lower to run"; return; }
    const surge = w.arena.waterAgenda ? [] : null;
    let prev = [m.x, m.y];
    for (const [x, y] of path) {
      if (surge) surge.push([x, y]);
      const u = !surge && unitAt(w, x, y);
      if (u) damageUnit(w, u, def.damage, def.channel, prev, events, def.shove, "The flood surges:", m.kind, m.id);
      const f = active(w, "brushfire"); if (f && K(x, y) in f.tiles) { removeTile(f, x, y); events.push({ kind: "fireOut", at: [x, y], text: `The flood puts out fire at (${x},${y}).` }); }
      if (!surge) w.wet[K(x, y)] = w.round + 3;
      if ((w.dams || []).includes(K(x,y))) { m.strength -= 1; events.push({kind:"wildTerrain",id:m.id,at:[x,y],text:`Check Dam at (${x},${y}) reduces flood strength by 1.`}); }
      if ((w.gardens || []).includes(K(x,y))) { m.done="absorbed by a Rain Garden"; events.push({kind:"wildTerrain",id:m.id,at:[x,y],text:`Rain Garden at (${x},${y}) absorbs the flood front.`}); }
      // L2: a soaking mat drinks the front (strength, not a full stop: a garden ends it, a mat only weakens it).
      for (const f of w.wild || []) {
        const soak = (((W.fields || {})[f.kind] || {}).clear || {}).soakFlood;
        if (f.form === "field" && soak && f.tiles && K(x, y) in f.tiles) {
          m.strength -= soak;
          events.push({ kind: "wildTerrain", id: m.id, at: [x, y], text: `${W.fields[f.kind].label} at (${x},${y}) soaks the flood front.` });
        }
      }
      if ((w.drains || []).includes(K(x,y))) { m.done="routed away by graded drainage"; events.push({kind:"wildTerrain",id:m.id,at:[x,y],text:`Graded drainage at (${x},${y}) routes the flood front away.`}); }
      if (def.absorbOn.includes(w.arena.map[y][x])) m.strength -= 1;
      m.x = x; m.y = y; prev = [x, y];
      if (m.strength <= 0 || m.done) break;
    }
    if (surge) events.push({ kind: "waterSurge", tiles: surge, volume: 2, text: "The wild flash flood" });
    events.push({ kind: "wildMove", id: m.id, to: [m.x, m.y], text: `The flash flood runs to (${m.x},${m.y}) (strength ${Math.max(0, m.strength)}).` });
    if (m.strength <= 0) m.done = "soaked into permeable ground";
  }

  // L2 (bryophyte, H2): tile hit points and dormancy live in parallel maps so m.tiles keeps its age
  // shape. addTile/removeTile are the only writers of m.tiles; the parallel life-maps (tileHp, dormant,
  // moist, transitions) are written only by the helpers, dormancyTick (sleep/wake) and clearTiles (HP
  // banking on a hit), and every removal path cleans all maps through removeTile, so no path orphans an
  // entry (T-H2 pins this by grep).
  function fieldFullHp(kind) { const hp = (((W.fields || {})[kind] || {}).clear || {}).hp; return hp == null ? null : hp; }
  function addTile(m, x, y) {
    const k = K(x, y);
    m.tiles[k] = 0;
    const full = fieldFullHp(m.kind);
    if (full != null) (m.tileHp ||= {})[k] = full;
  }
  function removeTile(m, x, y) {
    const k = K(x, y);
    delete m.tiles[k];
    if (m.tileHp) delete m.tileHp[k];
    if (m.dormant) delete m.dormant[k];
    if (m.moist) delete m.moist[k];
    if (m.transitions) delete m.transitions[k];
  }
  function ageTile(m, k) { m.tiles[k] += 1; }
  // A tile of the named moss kind at (x, y), in any field.
  function mossAt(w, kind, x, y) {
    const k = K(x, y);
    return (w.wild || []).some((f) => f.kind === kind && f.form === "field" && f.tiles && k in f.tiles);
  }
  // L3: a fighter seeds a field on open ground. One field per kind and owner (a second seeding adds tiles to it), at most
  // ownedFields.perOwner for one fighter and .perBattle in all. It keeps the side its owner had when it was first seeded (D6).
  function seedField(world, kind, tiles, ownerId) {
    const w = clone(world), row = (W.fields || {})[kind], no = (error) => ({ world: w, events: [], tiles: [], error });
    const owner = living(w).find((u) => u.id === ownerId);
    if (!row?.effects?.ally && !row?.effects?.foe) return no("That kind of field takes no side, so nobody can seed it.");
    if (!owner) return no("Only a standing fighter can seed a field.");
    const mine = w.wild.filter((m) => owned(m) && !m.done), cap = W.rules.ownedFields;
    let m = mine.find((f) => f.kind === kind && f.owner === ownerId);
    if (!m && mine.filter((f) => f.owner === ownerId).length >= cap.perOwner) return no(`One fighter can keep ${cap.perOwner} fields at most.`);
    if (!m && mine.length >= cap.perBattle) return no(`A battle holds ${cap.perBattle} seeded fields at most.`);
    const open = (tiles || []).filter(([x, y]) => walkable(w, x, y) && !["w", "~"].includes(w.arena.map[y][x]) && !(m && K(x, y) in m.tiles));
    if (!open.length) return no("Nothing can take root there.");
    if (!m) { spawn(w, kind, open[0], "seeded", { owner: ownerId, side: owner.side }); m = w.wild[w.wild.length - 1]; }
    for (const [x, y] of open) addTile(m, x, y);
    return { world: w, tiles: open, events: [{ kind: "fieldSeed", id: m.id, tiles: open, text: `${row.label} takes root at ${open.map((at) => `(${at.join(",")})`).join(", ")}.` }] };
  }
  // Field spread candidates: adjacent tiles with their chance.
  function frontier(w, m) {
    const def = W.monsters[m.kind], out = new Map();
    const row = (W.fields || {})[m.kind] || null, sp = (row && row.spread) || {};
    const bonus = sp.mode === "bonus" ? (sp.bonus || {}) : null;   // L1 (bryophyte): spread as data
    if (bonus && (w.round - (m.born ?? 0)) % (sp.every || 1) !== 0) return [];   // spreads every Nth round only
    const shade = sp.shadeSkip || (bonus && bonus.shade != null) ? VR.shadeTiles(w.arena) : new Set();
    const onto = sp.onto || [",", "m"];
    for (const k of Object.keys(m.tiles)) {
      if (m.dormant && k in m.dormant) continue;   // L2: dormant tiles do not spread
      const [x, y] = P(k);
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy, nk = K(nx, ny);
        if (!inside(w.arena, nx, ny) || nk in m.tiles || out.has(nk)) continue;
        if (bonus) {
          const f = bonusChance(w, m, sp, bonus, shade, nx, ny);
          if (f > 0) out.set(nk, { at: [nx, ny], chance: Math.min(1, f) });
        } else if (sp.mode === "fuel") {
          const c = isFuel(w, nx, ny) * (def.biomeMul[w.arena.archetype] ?? 1);
          if (c > 0) out.set(nk, { at: [nx, ny], chance: Math.min(1, c) });
        } else {
          const ch = w.arena.map[ny][nx];
          if (!onto.includes(ch) || shade.has(nk) || objAt(w, nx, ny)?.blocksMove) continue;
          const edge = DIRS.some(([ex, ey]) => inside(w.arena, nx + ex, ny + ey) && w.arena.map[ny + ey][nx + ex] !== ch);
          out.set(nk, { at: [nx, ny], chance: edge ? (sp.edgeChance ?? 1) : (sp.openChance ?? 0.6) });
        }
      }
    }
    return [...out.values()].sort((a, b) => (K(...a.at) < K(...b.at) ? -1 : 1));
  }
  // L1 (bryophyte): a "bonus" spread row. A tile takes base + each bonus it earns (shade, wet or beside water,
  // a hard tile); `onto` limits the tile chars; `only` names the bonuses a tile must earn at least one of.
  function bonusChance(w, m, sp, bonus, shade, x, y) {
    const ch = w.arena.map[y][x], t = D.terrain[ch] || {}, k = K(x, y);
    const water = (cx, cy) => inside(w.arena, cx, cy) && ["w", "~"].includes(w.arena.map[cy][cx]);
    if (t.blocksMove || objAt(w, x, y)?.blocksMove || (sp.onto ? !sp.onto.includes(ch) : water(x, y))) return 0;   // water itself only when `onto` names it
    // L2: `nearKind` is a tile of another field of the same kind beside the candidate, so one mat can
    // bridge toward a neighboring mat while a lone mat never takes dry open ground.
    const nearKind = !!(m && m.kind && (w.wild || []).some((f) => f !== m && f.kind === m.kind && f.form === "field" && f.tiles && DIRS.some(([dx, dy]) => K(x + dx, y + dy) in f.tiles)));
    const has = {
      shade: shade.has(k),
      wet: (w.wet[k] ?? -1) >= w.round || water(x, y) || DIRS.some(([dx, dy]) => water(x + dx, y + dy)),
      hard: (t.tags || []).includes("hard"),
      nearKind,
    };
    if (sp.only && !sp.only.some((b) => has[b])) return 0;
    return Object.keys(has).reduce((c, b) => c + (has[b] ? bonus[b] || 0 : 0), sp.base || 0);
  }
  function actSpread(w, m, events) {
    const row = W.fields[m.kind], sp = row.spread;
    const opts = frontier(w, m).filter((f) => roll(w, m.id, "grow:" + K(...f.at)) < f.chance).slice(0, sp.perRound ?? 1);
    for (const f of opts) { addTile(m, f.at[0], f.at[1]); events.push({ kind: "fieldGrow", field: m.kind, at: f.at, text: `${row.label} grows onto (${f.at.join(",")}).` }); }
  }
  function actFire(w, m, events) {
    const def = W.monsters.brushfire;
    // burn what's already burning
    for (const k of Object.keys(m.tiles)) {
      const [x, y] = P(k);
      if ((w.gardens || []).includes(k)) { removeTile(m, x, y); events.push({kind:"fireOut",at:[x,y],text:`Rain Garden extinguishes fire at (${x},${y}).`}); continue; }
      // L2: fire burns moss where it stands. Data-driven: any numbered-HP field whose clear row is not
      // fire-proof (the creeper's null-HP row and sphagnum are excluded by the hp/fire tests, not by kind).
      for (const c of w.wild || []) {
        const crow = (((W.fields || {})[c.kind] || {}).clear || {});
        if (c.form !== "field" || typeof crow.hp !== "number" || crow.fire === false || !c.tiles || !(k in c.tiles)) continue;
        removeTile(c, x, y);
        events.push({ kind: "mossBurned", at: [x, y], text: `Fire burns ${W.fields[c.kind].label.toLowerCase()} at (${x},${y}).` });
      }
      const u = unitAt(w, x, y); if (u) damageUnit(w, u, def.damage, def.channel, [x, y], events, 0, "Fire:", m.kind, m.id);
      const o = objAt(w, x, y);
      if (o && !o.protected && o.maxHp) { const r = VR.damageObject(w.arena, o.id, def.objectDamage, { from: [x - 1, y], channel: "citrinitas" }); w.arena = r.arena; events.push(...r.events); }
      ageTile(m, k);
    }
    // spread
    for (const f of frontier(w, m)) if (roll(w, m.id, "spread:" + K(...f.at)) < f.chance) { addTile(m, f.at[0], f.at[1]); events.push({ kind: "fireSpread", at: f.at, text: `Fire spreads to (${f.at.join(",")}).` }); }
    // burn out
    for (const [k, n] of Object.entries(m.tiles)) if (n >= def.burnRounds) {
      const [x, y] = P(k); removeTile(m, x, y);
      if (def.fuel[w.arena.map[y][x]]) w.arena.map = w.arena.map.map((row, yy) => (yy === y ? row.slice(0, x) + def.burntTo + row.slice(x + 1) : row));
      events.push({ kind: "fireOut", at: [x, y], text: `(${x},${y}) burns out.` });
    }
    if (!Object.keys(m.tiles).length) m.done = "no fuel left: it burns out";
  }
  function actCreeper(w, m, events) {
    const def = W.monsters.creeper;
    for (const k of Object.keys(m.tiles)) {
      const [x, y] = P(k), u = unitAt(w, x, y);
      // a stronger hold (Overgrowth 99, Esker's ridge) is never overwritten by the vine
      if (u) { u.status = u.status || {}; const held = u.status.entangled, heldCut = typeof held === "number" ? held : held?.lostMove || 0; if (heldCut < def.entangle.lostMove) u.status.entangled = def.entangle.lostMove; events.push({ kind: "entangle", target: u.id, at: [x, y], text: `${u.name || u.id} is tangled in creeper: −${def.entangle.lostMove} move next turn.` }); }
      const o = objAt(w, x, y); if (o && o.material === "plant" && !o.protected) { const r = VR.damageObject(w.arena, o.id, def.smother, {}); w.arena = r.arena; events.push(...r.events); }
    }
    const opts = frontier(w, m).filter((f) => roll(w, m.id, "grow:" + K(...f.at)) < f.chance).slice(0, W.fields.creeper.spread.perRound);
    for (const f of opts) { addTile(m, f.at[0], f.at[1]); events.push({ kind: "creeperGrow", at: f.at, text: `Creeper grows onto (${f.at.join(",")}).` }); }
  }

  // L2 (bryophyte): tile hit points. clear.hp null (creeper) clears at once on any damaging footprint;
  // a number tracks per-tile HP: normal attacks remove `amount` (1), area effects ceil(potency / 4), the
  // tile is removed at 0. Dormant tiles ignore everything but fire or area potency 8+. A blow that does
  // not clear a live tile scatters one neighbouring tile 1 in 4 (seeded). Kinds with no clear.hp row
  // (brushfire) are never attack-clearable.
  // Every field of the kind that holds the tile takes the hit, whichever was made first (R-20261217-38); the line that
  // says it is cleared comes once, when none of them is left there.
  function clearTiles(world, tiles, hit = {}, kind = "creeper") {
    const w = clone(world), events = [];
    const row = ((W.fields || {})[kind] || {}).clear || {};
    const label = (((W.fields || {})[kind] || {}).label) || kind;
    const hp = row.hp;
    const amount = hit.amount ?? 0, potency = hit.potency ?? 0, fire = !!hit.fire;
    const holds = (x, y) => w.wild.filter((m) => m.kind === kind && m.tiles && K(x, y) in m.tiles);
    const hitTile = (c, x, y) => {
      const k = K(x, y);
      if (hp === null) return removeTile(c, x, y);   // the creeper keeps its old rule: instant
      if (fire) return row.fire === false ? undefined : removeTile(c, x, y);   // sphagnum: fire does not cross it
      if (c.dormant && k in c.dormant) return potency >= 8 ? removeTile(c, x, y) : undefined;   // dormant ignores ordinary blows and small areas alike
      const left = ((c.tileHp || {})[k] ?? hp) - amount;
      if (left <= 0) return removeTile(c, x, y);
      (c.tileHp ||= {})[k] = left;
      if (roll(w, c.id, "scatter:" + k) < 0.25) {
        const opts = DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => inside(w.arena, nx, ny) && !(K(nx, ny) in c.tiles) && walkable(w, nx, ny) && !unitAt(w, nx, ny));
        if (opts.length) {
          const at = opts[Math.floor(roll(w, c.id, "scatter-at:" + k) * opts.length)];
          addTile(c, at[0], at[1]);
          events.push({ kind: "fieldScatter", at, text: `${label} fragments scatter onto (${at.join(",")}).` });
        }
      }
    };
    if (hp !== undefined) for (const [x, y] of tiles) {
      const on = holds(x, y);
      for (const c of on) hitTile(c, x, y);
      if (on.length && !holds(x, y).length) events.push({ kind: row.eventKind || "creeperCleared", at: [x, y], text: `${label} cleared at (${x},${y}).` });
    }
    for (const c of w.wild) if (c.kind === kind && c.tiles && !Object.keys(c.tiles).length) c.done = "cleared";
    return { world: w, events: events.concat(fleeing(w)) };
  }
  // Damage to a unit monster from any combatant (engine hook).
  function hurtMonster(world, id, amount, by = null, holdRounds = 0) {
    const w = clone(world), m = w.wild.find((x) => x.id === id), events = [];
    if (!m || m.form !== "unit") return { world: w, events };
    hurtIn(w, m, amount, by, events);
    // R-20261221-47. An animal can bolt on the very hit that puts down roots.
    if (amount > 0 && !m.done && holdRounds > 0)
      (m.status ||= {}).entangled = { lostMove: 99, wildUntil: w.round + holdRounds - 1 };
    return { world: w, events: events.concat(fleeing(w)) };
  }
  // The body of a hurt, in place (hurtMonster clones; the hunt runs inside the environment phase's own copy).
  function hurtIn(w, m, amount, by, events) {
    const id = m.id;
    if (m.fed && amount > 0) { delete m.fed; events.push({ kind: "wildWake", id, text: `${m.name} is hurt off its meal.` }); }   // D2: a hurt wakes a feeding hunter
    if (m.kind === "nettleCaterpillar" && by && amount > 0) {            // docile until hurt: now it knows who did it
      if (!m.hostile || m.hostile.target !== by) events.push({ kind: "wildProvoked", id, target: by, text: "The caterpillar rears: it has been hurt, and it has marked who did it." });
      m.hostile = { target: by, until: w.round + W.monsters.nettleCaterpillar.hostileRounds };
    }
    if (m.kind === "nettleCaterpillar" && m.curled) amount = Math.ceil(amount * W.monsters.nettleCaterpillar.curledDamageMul);   // curled: the spines take half of it
    m.lf = Math.max(0, m.lf - amount);
    if (m.kind === "nettleCaterpillar" && m.lf > 0 && m.lf <= W.monsters.nettleCaterpillar.curlBelow * m.maxLF && !m.curled) { m.curled = true; events.push({ kind: "wildCurl", id, text: "The caterpillar curls into a ball of spines. It will not move, and blows glance off it." }); }
    events.push({ kind: "wildHurt", id, amount, text: `${m.name} takes ${amount} (${m.lf}/${m.maxLF}).` });
    if (m.lf === 0) {
      m.done = "defeated";
      // Loot v1: fallen wilds drop field items to the ground (contestable by either side). Names are local: this module has no pickups import.
      // The porgy always leaves its body: a raw salema, ready to eat.
      // W4 (R-20261127-15): a fallen bird always leaves feathers, a crafting drop.
      const WILD_LOOT = m.kind === "porgy" ? { chance: 1, items: [["fish", "Raw salema"]] }
        : ["ducks", "chicken", "moa"].includes(m.kind) ? { chance: 1, items: [["feather", "Feathers"]] }
        : { chance: 0.4, items: [["bait", "Bait"], ["flare", "Flare"], ["noisemaker", "Noisemaker"], ["waterCan", "Watering can"], ["borate", "Borate treatment"]] };
      if (roll(w, m.id, "loot") < WILD_LOOT.chance) {
        const [item, name] = WILD_LOOT.items[Math.floor(roll(w, m.id, "loot-item") * WILD_LOOT.items.length)];
        let n = 0; for (const p of w.arena.pickups || []) n = Math.max(n, +String(p.id).slice(1) || 0);
        (w.arena.pickups ||= []).push({ id: "i" + (n + 1), item, x: m.x, y: m.y });
        events.push({ kind: "loot", target: m.id, item, tiles: [[m.x, m.y]], text: `${name} spills from the fallen ${m.name} at (${m.x},${m.y}).` });
      }
    }
    else pigFlight(m);
  }
  const injuryFlight = { feralPig: "badly hurt", wolf: "hurt, it slinks off" };
  function pigFlight(m) {
    if (m.kind === "feralPig" && m.lf <= 0.4 * m.maxLF) m.fleeing = injuryFlight[m.kind];
  }

  // ── flee / end ───────────────────────────────────────────────────────────
  // R-20261221-47 and -54. A chant suspends action. The bell at dawn does not
  // lift a hold. A defeat or somebody driving the animal off still takes it out.
  function departure(m, round) {
    const def = W.monsters[m.kind], who = { id: m.id, monster: m.kind };
    if (!m.done && m.fleeing !== "startled" && m.fleeing !== "borate") {
      if (m.suspended) return null;
      if (m.form === "unit" && wildHeld(m, round)) {
        delete m.fleeing;
        const hold = m.status.entangled;
        if (!hold?.wildUntil || hold.strained) return null;
        hold.strained = true;
        return { ...who, kind: "wildStrain", text: `${def.name} strains against the roots.` };
      }
      if (m.dawnDue) return { ...who, kind: "wildFlee", at: [m.x, m.y], text: `${m.name} slips away at dawn.` };
    }
    return { ...who, kind: m.done ? "wildEnd" : "wildFlee", text: `${def.name} ${m.done ? "is gone" : "flees"}: ${m.done || m.fleeing}.` };
  }
  function atDawn(m, round) {
    m.dawnDue = true;
    return departure(m, round);
  }

  // A chant may outlast the last root. Settle a waiting departure before the
  // next action, including a night visitor whose channeler has just fallen.
  function afterChant(m, round) {
    if (m.fleeing && m.fleeing === injuryFlight[m.kind] && m.lf > 0.4 * m.maxLF) delete m.fleeing;
    return m.dawnDue || m.fleeing || m.done ? departure(m, round) : null;
  }

  function fleeing(w) {
    const events = [];
    for (const m of [...w.wild]) {
      const def = W.monsters[m.kind];
      if (m.kind === "termites" && !m.fleeing && !m.done) {
        const wood = (w.arena.objects || []).some((o) => o.material === "wood" && !o.protected && !w.treated.includes(o.id) && man(o.x, o.y, m.x, m.y) <= def.seekWood);
        if (!wood && !prey(w).some((u) => man(u.x, u.y, m.x, m.y) <= def.seekUnits)) m.fleeing = "nothing left to eat";
      }
      if (m.kind === "brushfire" && !Object.keys(m.tiles).length) m.done = m.done || "burned out";
      if (m.kind === "wolf" && !m.fleeing && m.lf <= m.maxLF * 0.4) m.fleeing = injuryFlight[m.kind];   // the pig rule (PROTOTYPES.md)
      if (m.kind === "ducks" && !m.fleeing && !waterTiles(w).some(([x, y]) => man(x, y, m.x, m.y) <= W.monsters.ducks.seekWater) && !prey(w).some((u) => man(u.x, u.y, m.x, m.y) <= W.monsters.ducks.seekUnits)) m.fleeing = "no water near, it wanders off";
      if (m.kind === "nettleCaterpillar" && !m.fleeing && !m.done && !m.curled && !edible(w).length && !living(w).some((u) => u.plant)) m.fleeing = "nothing left to eat";
      if (m.fleeing || m.done || m.dawnDue) {
        const ev = departure(m, w.round);
        if (!ev) continue;
        if (ev.kind !== "wildStrain") w.wild = w.wild.filter((x) => x !== m);
        events.push(ev);
      }
    }
    return events;
  }

  // ── appear (seeded; only rolls while the condition holds) ───────────────
  function appearances(w) {
    const events = [], R = w.recent || {};
    if (w.gaiaAwakeningPending && !w.gaiaInvoked && canAppear(w, "gaia")) {
      const source = living(w).find(u => u.id === w.gaiaProvokedBy), at = edgeTileNear(w, source ? [source.x, source.y] : [0, Math.floor(w.arena.map.length / 2)]);
      if (at) events.push(spawn(w, "gaia", at, "six or more permanent soil levels have been cut from the landscape"));
    }
    if (w.round < W.rules.noAppearBeforeRound) return events;
    const at0 = (list) => list && list.length ? list[0] : null;
    const tryKind = (kind, cond, at, reason) => {
      if (!cond || !at || !canAppear(w, kind)) return;
      const rule = W.monsters[kind].appear.find((r) => r.when === cond);
      const follows = Object.keys(W.monsters[kind].eats || {}).some((k) => active(w, k)) ? (HUNT().followMul ?? 2) : 1;   // predators follow prey (W1)
      if (roll(w, kind, "appear:" + cond) < rule.chance * follows) events.push(spawn(w, kind, at, reason));
    };
    // brushfire: repeated ground strikes on dry fuel in a fire-prone biome
    const bf = W.monsters.brushfire.appear[1];
    if ((R.groundStrikesOnFuel || 0) >= bf.atLeast && bf.biomes.includes(w.arena.archetype)) {
      const fuel = []; w.arena.map.forEach((r, y) => [...r].forEach((_, x) => { if (isFuel(w, x, y) && !unitAt(w, x, y)) fuel.push([x, y]); }));
      tryKind("brushfire", "groundStrikesOnFuel", fuel[Math.floor(roll(w, "brushfire", "where") * fuel.length)], "sparks from repeated strikes on dry fuel");
    }
    tryKind("flashFlood", "cisternBurst", at0(R.cisternBursts), "a burst cistern empties downhill");
    tryKind("flashFlood", "bridgeCollapseOverWater", at0(R.bridgeCollapsesOverWater), "the collapse dams and releases the channel");
    const debris = (w.arena.objects || []).filter((o) => ["stump", "log"].includes(o.type) && !wildAt(w, o.x, o.y));
    if (debris.length) {
      const o = debris[Math.floor(roll(w, "termites", "where") * debris.length)];
      const spot = walkable(w, o.x, o.y) ? [o.x, o.y] : DIRS.map(([dx, dy]) => [o.x + dx, o.y + dy]).find(([x, y]) => walkable(w, x, y) && !unitAt(w, x, y));
      tryKind("termites", "woodDebris", spot, "drawn out of the woody debris");
    }
    const cat = W.monsters.nettleCaterpillar, catRule = cat.appear[0];
    if (w.round >= catRule.round) {
      const hosts = edible(w).filter((o) => cat.hosts.includes(o.type));
      if (hosts.length) {
        const o = hosts[Math.floor(roll(w, "nettleCaterpillar", "where") * hosts.length)];
        const spot = DIRS.map(([dx, dy]) => [o.x + dx, o.y + dy]).find(([x, y]) => walkable(w, x, y) && !unitAt(w, x, y) && !wildAt(w, x, y));
        tryKind("nettleCaterpillar", "hostPlants", spot, `it was on the ${VR.label(o)} all along`);
      }
    }
    const pigRule = W.monsters.feralPig.appear[1];
    if (w.round >= pigRule.round && pigRule.biomes.includes(w.arena.archetype)) tryKind("feralPig", "roundAtLeast", edgeTileNear(w, [0, Math.floor(w.arena.map.length / 2)], "pig-brush"), "wanders in from the brush");
    // Muse-2's wild types: ducks near water; dogs and the moa by biome (both wait for their art: ready false)
    { const dr = W.monsters.ducks.appear[0], water = waterTiles(w);
      if (w.round >= dr.round && water.length) { const shore = water.map(([x, y]) => DIRS.map(([dx, dy]) => [x + dx, y + dy])).flat().filter(([x, y]) => walkable(w, x, y) && !unitAt(w, x, y) && !wildAt(w, x, y));
        const spot = shore.length ? shore[Math.floor(roll(w, "ducks", "shore") * shore.length)] : null;
        tryKind("ducks", "nearWater", spot, "a feral flock comes up from the water"); } }
    { const pr = W.monsters.porgy.appear[0], open = underwaterSpawnTiles(w, "porgy");
      if (w.round >= pr.round && open.length) tryKind("porgy", "inWater", open[Math.floor(roll(w, "porgy", "where") * open.length)], "a salema flickers under the water"); }
    { const kr = W.monsters.kraken.appear[0], open = underwaterSpawnTiles(w, "kraken");
      if (w.round >= kr.round && open.length) tryKind("kraken", "inWater", open[Math.floor(roll(w, "kraken", "where") * open.length)], "a kraken rises from the deep"); }
    for (const kind of ["wolf", "moa", "sasquatch", "chicken", "tiger"]) { const r = W.monsters[kind].appear[0];
      if (w.round >= r.round && r.biomes.includes(w.arena.archetype)) tryKind(kind, "roundAtLeast", edgeTileNear(w, [w.arena.map[0].length - 1, Math.floor(w.arena.map.length / 2)], kind, kind), kind === "wolf" ? "a howl, and a pariah dog trots in" : kind === "moa" ? "a moa stalks in and settles on a nest" : kind === "chicken" ? "a rooster crows, and a feral flock struts in" : kind === "tiger" ? "the grass goes still, and a tiger slips in" : "something huge steps out of the treeline"); }
    const disturbance = w.arena.map.join("").split("").filter((c) => c === "*").length + debris.length + (w.disturbed || 0);
    if (disturbance >= W.monsters.creeper.appear[0].atLeast) {
      const soil = []; w.arena.map.forEach((r, y) => [...r].forEach((c, x) => { if ([",", "m"].includes(c) && !objAt(w, x, y) && !unitAt(w, x, y)) soil.push([x, y]); }));
      tryKind("creeper", "disturbance", soil[Math.floor(roll(w, "creeper", "where") * soil.length)], "it takes hold of the disturbed ground");
    }
    return events;
  }

  // A wild creature's poison (status.poison, written by engine/conditions.js applyPoison): LF off each of its acts, never below 1
  // (poison weakens; it does not finish anyone by itself, as for fighters). Wild creatures spend no action points, so apLoss has no hold here.
  function poisonTick(m, events) {
    const p = m.status?.poison; if (!p || m.done || !(p.turnsLeft > 0)) return;
    const before = m.lf; m.lf = Math.max(1, m.lf - p.lf); p.turnsLeft -= 1;
    events.push({ kind: "wildPoison", id: m.id, at: [m.x, m.y], text: `${p.label}: ${m.name} loses ${before - m.lf} LF${p.turnsLeft > 0 ? ` (${p.turnsLeft} more turn${p.turnsLeft === 1 ? "" : "s"})` : "; the poison wears off"}.` });
    if (p.turnsLeft <= 0) m.status.poison = null;
  }
  // L2 (bryophyte, H7): dormancy hysteresis. A cushion tile with no water within 2 for 3 rounds
  // goes dormant; a dormant tile revives at half HP after 2 consecutive wet rounds. At most 4
  // transitions per tile per battle; the 5th sticks in place with one log line. Sphagnum never sleeps.
  function wetNear(w, x, y) {
    if ((w.wet[K(x, y)] ?? -1) >= w.round) return true;   // a wet entry (Water Can, dew)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 2 || (!dx && !dy)) continue;
      const nx = x + dx, ny = y + dy;
      if (!inside(w.arena, nx, ny)) continue;
      if (["w", "~"].includes(w.arena.map[ny][nx])) return true;   // a water tile within 2
      if (mossAt(w, "sphagnum", nx, ny)) return true;   // a bog never lets its neighbor dry
      if ((w.gardens || []).includes(K(nx, ny))) return true;   // a Rain Garden within 2
    }
    return false;
  }
  function dormancyTick(w, m, events) {
    const row = ((W.fields || {})[m.kind] || {}).clear || {};
    if (!row.dormant) return;   // only cushion sleeps; sphagnum and test rows never do
    const words = (((W.fields || {})[m.kind] || {}).log) || {};   // the fields-row log lines, not literals
    for (const k of Object.keys(m.tiles)) {
      if ((m.transitions?.[k] ?? 0) >= 5) continue;   // stuck: silent from here on
      const [x, y] = P(k);
      const wet = wetNear(w, x, y);
      const cur = m.moist?.[k] ?? 0;
      const n = wet ? (cur > 0 ? cur + 1 : 1) : (cur < 0 ? cur - 1 : -1);
      (m.moist ||= {})[k] = n;
      const asleep = !!m.dormant && k in m.dormant;
      const tr = (m.transitions?.[k] ?? 0);
      if (!asleep && n <= -3) {
        (m.transitions ||= {})[k] = tr >= 4 ? 5 : tr + 1;
        if (tr >= 4) events.push({ kind: "mossSettled", at: [x, y], text: "The mat settles into wakefulness." });
        else { (m.dormant ||= {})[k] = w.round; m.moist[k] = 0; events.push({ kind: "fieldDormant", at: [x, y], text: words.dormant || "The moss dries out and sleeps." }); }
      } else if (asleep && n >= 2) {
        (m.transitions ||= {})[k] = tr >= 4 ? 5 : tr + 1;
        if (tr >= 4) events.push({ kind: "mossSettled", at: [x, y], text: "The mat settles into dormancy." });
        else {
          delete m.dormant[k];
          (m.tileHp ||= {})[k] = Math.max(1, Math.floor((row.hp ?? 3) / 2));
          m.moist[k] = 0;
          events.push({ kind: "fieldRevive", at: [x, y], text: words.revive || "The moss wakes." });
        }
      }
    }
  }
  function environmentPhase(world) {
    const w = clone(world), events = [];
    w.bait = w.bait.filter((b) => b.untilRound >= w.round);
    for (const m of [...w.wild]) {
      if (!w.wild.includes(m) || m.done) continue;   // eaten earlier this phase (the food web): it does not act
      if ((m.summoned && m.born >= w.round) || m.suspended) {   // first act next round, or after the C18 capture chant
        ageWildHolds(m, w.round, false);
        continue;
      }
      if (m.form === "unit") poisonTick(m, events);   // R-20261130-15: a poisoned wild creature loses LF at the start of its act (engine/conditions.js applyPoison)
      if (m.form === "unit") { actUnit(w, m, events); ageWildHolds(m, w.round, true); }
      else if (m.kind === "flashFlood") actFlood(w, m, events);
      else { const act = (((W.fields || {})[m.kind] || {}).act); if (act === "fire") actFire(w, m, events); else if (act === "creeper") actCreeper(w, m, events); else if (act === "spread") { dormancyTick(w, m, events); actSpread(w, m, events); } }
    }
    events.push(...fleeing(w));
    if (w.allowAppearances !== false) events.push(...appearances(w));
    w.recent = {};
    return { world: w, events };
  }

  function randomEventWave(world, count = 1, seed = 0) {
    const w = clone(world), events = [];
    // wave: false keeps a kind out of the random-event wave (Muse-2's wild types come by their own rules: ducks by the
    // water, dogs and the moa by biome; it also keeps saved replays of older battles true).
    const pool = Object.keys(W.monsters).filter(id => W.monsters[id].form === "unit" && id !== "gaia" && W.monsters[id].wave !== false);
    const table = (W.waveWeights || {})[w.arena.archetype] || (W.waveWeights || {}).default || {};   // site appetite: unlisted kinds keep weight 1
    const voice = (W.arrivalVoice || {})[w.arena.archetype] || (W.arrivalVoice || {}).default || ["drawn by the sudden disturbance"];
    const center = [Math.floor(w.arena.map[0].length / 2), Math.floor(w.arena.map.length / 2)];
    for (let i = 0; i < Math.min(3, Math.max(1, count)); i++) {
      const options = pool.filter(id => canAppear(w, id));
      if (!options.length) break;
      let h = 2166136261; for (const c of `${seed}:${w.round}:random-event-monster:${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      const weights = options.map(id => table[id] ?? 1), total = weights.reduce((a, b) => a + b, 0);
      let r = (h >>> 0) % total, kind = options[0];
      for (let k = 0; k < options.length; k++) { r -= weights[k]; if (r < 0) { kind = options[k]; break; } }
      const at = edgeTileNear(w, center, `${kind}-wave`); if (!at) break;
      events.push(spawn(w, kind, at, voice[(h >>> 0) % voice.length], { randomEvent: true, side: "wild" }));
    }
    return { world: w, events };
  }

  // What a spreading ground plant does, in the Bestiary's words, each line written from its `fields` row (L6). Other kinds have none.
  const GROWS = { shade: ["shaded"], wet: ["wet", "beside water"], hard: ["hard"], nearKind: ["beside another mat of its kind"] };
  function groundLines(kind, states = {}) {
    const row = (W.fields || {})[kind]; if (row?.act !== "spread") return [];
    const { spread: sp, clear: c, effects: fx } = row, out = [], or = (a) => a.length > 1 ? `${a.slice(0, -1).join(", ")} or ${a[a.length - 1]}` : a[0];
    const soft = states[fx.ally?.state]?.mods?.find((m) => m.on === "taken"), drag = fx.foe?.entangle?.lostMove;
    if (soft) out.push(`The side it belongs to takes ${Math.round((1 - soft.mult) * 100)}% less from impact and falls while standing on it.`);
    if (drag) out.push(`Anyone from another side who stands in it moves ${drag} tile${drag === 1 ? "" : "s"} less.`);
    out.push(`Each tile has ${c.hp} HP. A blow that does not clear a tile can scatter a piece onto the ground beside it.`);
    out.push(c.fire ? "Fire clears it." : "Fire cannot cross it.");
    if (c.soakFlood) out.push(`Each tile takes ${c.soakFlood} from a flash flood's strength.`);
    if (c.dormant) out.push("After a few rounds with no water near, it dries out and sleeps: it helps nobody until water comes back, and only fire or a strong area blow clears it.");
    out.push(`Grows by up to ${sp.perRound} tile${sp.perRound === 1 ? "" : "s"} a round, onto ground that is ${or(sp.only.flatMap((k) => GROWS[k]))}.`);
    return out;
  }

  function newWorld({ seed = 0, round = 1, arena, units }) {
    return { seed, round, arena, units: units.map((u) => ({ ...u })), wild: [], wet: {}, treated: [], bait: [], recent: {}, spawnCounts: {} };
  }

  return { newWorld, groundLines, useItem, telegraph, atDawn, afterChant, environmentPhase, appearances, summonMonster, randomEventWave, seedField, clearTiles, startFlood, overgrow, igniteFuel, hurtMonster, scavenging, frontier, floodPath, underwaterSpawnTiles, data: W };
});
