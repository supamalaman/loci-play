"use strict";
// Orgonite tower (ORGONITE.md §10.2): a 1-tile anti-dream structure. Plant orgonite spends 1 puck
// and 40 AP to raise it on an adjacent open tile. Its Chebyshev r=2 field grounds Dream Space,
// dream-monster surfacing, and summons. One live tower per side. Neutral: it hurts the planter too.
//
//   liveTowers(objects) / inField(objects, x, y) / extraTicks(objects, x, y)
//   dreamDamageMul(attacker, target, objects)   1.25 only inside a live tower field (R-20261110-41)
//   plantError(s, a, at) / plantSites(s, a) / makeTower(s, a, x, y)
//   Orgonite reactions S1 (claude-orgonite-reactions-spec, R-20261122-03/-04): drilled(a), armDrilled(s), groundTheDream(s, owner, h), lanceTheDream(s, owner, h) (S2)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatOrgonite = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RULES = {
    ap: 40,
    hp: 24,
    radius: 2,
    perSide: 1,
    damageMul: 1.25,
    extraSummonTicks: 1,
    sprite: "orgonite-tower",
    name: "Orgonite tower",
  };
  // Worn charm (ORGONITE.md §10.3). The kiln recipe (3 orgonite + 10 Seeds) lives in crafting.js.
  const CHARM = {
    id: "orgoniteCharm",
    damageMul: 0.8,
    summonPhiAdd: 2,
    dreamDrainAdd: 10,
  };
  const REACT = { trait: "orgoniteDrilled", puck: 1, debt: 20, lance: "orgoniteLance" };   // Ground the Dream (S1) and the Lance that answers when no tower can drop (S2), below
  const FIELD = "Its r=2 field (5×5, two tiles in any direction including diagonals) stops Dream Space from opening, stops dream monsters from surfacing, hits dream monsters ×1.25 inside the field, grounds Slip Bubble and Carry the Bubble when either end of the leap is in the field, and costs any summon on a turn limit 1 extra turn at turn end (overrides a frozen Dream Space clock; two fields still cost 1 extra, not 2). One tower per side. Neutral: it grounds your own dream, summons and leaps too.";
  const COPY = {
    plant: "Plant orgonite",
    refusal: "Orgonite grounds the dream here.",
    leapRefusal: "The orgonite field grounds the leap here.",
    groundedLeap: "Grounded the Leap: orgonite planted against a sworn teleporter.",
    help: `Plant orgonite · 40 AP · 1 puck. Raises a 24 HP tower on an adjacent open tile. ${FIELD}`,
    here: "Orgonite field: dreams are grounded here.",
    standing: "In an Orgonite field",
    standingHelp: `No Dream Space opens from here. A dream monster standing here takes ×${RULES.damageMul}, and a summon on a turn limit loses ${RULES.extraSummonTicks} more at each turn end.`,
    field: FIELD,
    thin: "stay thins in the orgonite field",
    charm: "Orgonite charm",
    groundWhy: `Orgonite Drilled: a reaction, ${REACT.puck} puck, ${REACT.debt} AP owed next turn.`,
    groundField: `Inside its field the dream has no grip: its boosts pause, Channel MAX is refused, summons lose an extra turn. Break the tower (${RULES.hp} HP) or step out.`,
    lanceWhy: (ap, pf) => `Orgonite Drilled: no tower could drop, so the Orgonite Lance answers the dream. Paid: the reaction, the full ultimate bar, ${pf} ΦF, and ${ap} AP owed next turn. The shot cannot be answered.`,
    maxRefusal: "Orgonite grounds the dream here: MAX cannot drink it.",
    charmHelp: "Dream monsters hit you ×0.8. A wrong name does not feed the dream. Summons and pact calls cost +2 ΦF. A called dream keeps its own price. Your Dream Space drains +10 more per turn.",
  };

  const cheb = (x0, y0, x1, y1) => Math.max(Math.abs(x0 - x1), Math.abs(y0 - y1));
  const live = (o) => !!o && o.type === "orgonite" && (o.hp ?? 0) > 0 && !o.dead;
  function liveTowers(objects) {
    return (objects || []).filter(live);
  }
  function inField(objects, x, y) {
    return liveTowers(objects).some((o) => cheb(o.x, o.y, x, y) <= RULES.radius);
  }
  // OH1: the ground a field covers, for drawing it. Every seen tile inside, each with the sides that face ground outside, so two fields that touch
  // have one outline. The arena's rim counts as outside. `site` asks the same about a tower that isn't planted yet.
  function ground(arena, seen = () => true, site = null) {
    const towers = site ? [{ type: "orgonite", hp: RULES.hp, x: site[0], y: site[1] }] : liveTowers(arena.objects), out = [];
    const inside = (x, y) => x >= 0 && y >= 0 && x < arena.w && y < arena.h && inField(towers, x, y);
    if (towers.length) for (let y = 0; y < arena.h; y++) for (let x = 0; x < arena.w; x++)
      if (inside(x, y) && seen(x, y)) out.push({ x, y, sides: [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([dx, dy]) => !inside(x + dx, y + dy)) });
    return out;
  }
  // OT1 (gemini-orgonite-anti-teleport-spec): either end of a voluntary leap inside a live tower's r=2 field is refused (both sides).
  function teleportBlocked(s, from, to) {
    const objects = s?.arena?.objects;
    const [fx, fy] = from || [];
    const [tx, ty] = to || [];
    if (fx == null || fy == null || tx == null || ty == null) return null;
    if (inField(objects, fx, fy) || inField(objects, tx, ty)) return COPY.leapRefusal;
    return null;
  }
  function extraTicks(objects, x, y) {
    return inField(objects, x, y) ? RULES.extraSummonTicks : 0;
  }
  function dreamDamageMul(attacker, target, objects) {
    if (!target?.dream) return 1;
    return inField(objects, target.x, target.y) ? RULES.damageMul : 1;
  }
  function charmDamageMul(target) {
    const m = target?.passives?.dreamMonsterDamageMul;
    return typeof m === "number" && m > 0 ? m : 1;
  }
  function charmChoice(traits) {
    const ids = (traits || []).map((t) => (typeof t === "string" ? t : t?.id)).filter(Boolean);
    if (ids.includes("summonerPride")) return "refuse";
    if (ids.includes("fearful") || ids.includes("nonBeliever")) return "prefer";
    return "neutral";
  }

  function occupied(s, x, y) {
    if (Object.values(s.actors || {}).some((u) => !u.defeated && u.x === x && u.y === y)) return true;
    if ((s.wild || []).some((w) => w.form === "unit" && !w.defeated && x >= w.x && x < w.x + (w.size?.w || 1) && y >= w.y && y < w.y + (w.size?.h || 1))) return true;
    return (s.arena?.objects || []).some((o) => o.x === x && o.y === y && ((o.hp ?? 0) > 0 || o.blocksMove));
  }
  function passableTile(s, x, y) {
    const map = s.arena?.map;
    if (!map || y < 0 || y >= map.length || x < 0 || x >= (map[y] || "").length) return false;
    const ch = map[y][x];
    if (/[#~T]/.test(ch)) return false;
    return !occupied(s, x, y);
  }
  function plantError(s, a, at) {
    if (!a) return "Choose who plants.";
    const stash = s.orgonite?.[a.side] ?? 0;
    if (stash < 1) return "Plant orgonite needs 1 orgonite.";
    if ((a.tempo ?? 0) < RULES.ap) return `Plant orgonite needs ${RULES.ap} action points.`;
    const mine = liveTowers(s.arena?.objects).filter((o) => o.side === a.side);
    if (mine.length >= RULES.perSide) return "One orgonite tower per side.";
    const [x, y] = at || [];
    if (!Number.isInteger(x) || !Number.isInteger(y)) return "Choose an adjacent open tile.";
    if (cheb(a.x, a.y, x, y) !== 1) return "Plant orgonite on an adjacent open tile.";
    if (!passableTile(s, x, y)) return "That tile is not open ground.";
    return "";
  }
  function plantSites(s, a) {
    if (!a || !s?.arena?.map) return [];
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const at = [a.x + dx, a.y + dy];
      if (!plantError(s, a, at)) out.push(at);
    }
    return out;
  }
  function makeTower(s, a, x, y) {
    return {
      id: `orgonite-${a.side}`,
      type: "orgonite",
      name: RULES.name,
      tags: ["structure", "building"],
      building: true,
      side: a.side,
      owner: a.id,
      sprite: RULES.sprite,
      x, y,
      hp: RULES.hp,
      maxHp: RULES.hp,
      cover: 0.5,
      blocksMove: true,
      moveCost: 0,
      material: "stone",
    };
  }

  // ── Ground the Dream (claude-orgonite-reactions-spec S1; R-20261122-03, R-20261122-04) ─────────────────────────
  // Drilled = the orgoniteDrilled trait, or a Posterity suit by crew (no trait slot). Each drilled unit starts with its own
  // puck (actor.orgonite, never the side stock). When an opposing Dream Space opens in sight, the first drilled unit in
  // initiative order that qualifies spends its reaction, the puck and REACT.debt AP of next-turn debt, and drops the
  // tower beside the dreamer, inside the dreamSpace action, so the reveal pass after the action already meets the field.
  const Suits = () => (typeof module === "object" && module.exports ? (() => { try { return require("../classes/posterity-suits.js"); } catch { return null; } })() : globalThis.ConceptCombatPosteritySuits) || null;
  const traitIds = (a) => (a?.traits || []).map((t) => (typeof t === "string" ? t : t?.id));
  function drilled(a) {   // crew = one of the six suit characters wearing its own pair; a player who only picks a suit's concept pair is not crew (spec 1: the player is never drilled in S1)
    const S = Suits();
    return !!a && (traitIds(a).includes(REACT.trait) || (!!S && Object.prototype.hasOwnProperty.call(S.PAIRS, a.character) && S.is(a)));
  }
  // Charm / Posterity drilled wearer vs a unit that voluntarily relocated this round (RULES.damageMul).
  function relocatedHitMul(attacker, target, round) {
    if (!attacker || !target || target.relocatedRound !== round) return 1;
    const charm = typeof attacker.passives?.dreamMonsterDamageMul === "number";
    if (!charm && !drilled(attacker)) return 1;
    return RULES.damageMul;
  }
  function armDrilled(s, units = Object.values(s.actors || {})) {   // one puck on each drilled unit's own actor: everybody at battle start, and whoever the law sends as they are seated (law/roster.js send). A clone gets none
    for (const u of units) if (drilled(u) && u.orgonite == null) u.orgonite = REACT.puck;
  }
  function groundSites(s, owner) {   // the open tiles beside the dreamer, in the plantSites scan order
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (passableTile(s, owner.x + dx, owner.y + dy)) out.push([owner.x + dx, owner.y + dy]);
    }
    return out;
  }
  function groundSite(s, owner, field) {   // the site whose field covers the most of the owner's summons inside the dream; ties: first scanned
    const summons = Object.values(s.actors || {}).filter((u) => !u.defeated && u.summon?.owner === owner.id && (!field?.contains || field.contains(u.x, u.y)));
    let best = null, most = -1;
    for (const at of groundSites(s, owner)) {
      const n = summons.filter((u) => cheb(at[0], at[1], u.x, u.y) <= RULES.radius).length;
      if (n > most) { best = at; most = n; }
    }
    return best;
  }
  const initiative = (s) => [...(s.order || []), ...Object.keys(s.actors || {})].filter((id, i, all) => all.indexOf(id) === i);
  function canReact(s, u, owner, h) {   // what both answers need: a drilled foe of the dreamer, free to act, with a reaction and sight
    if (!u || u.defeated || u.notArrived || u.escaped || (u.lf ?? 1) <= 0 || u.side === owner.side) return false;
    if (u.status?.stun || (u.reaction ?? 0) < 1 || !drilled(u)) return false;
    return !!h.hasSight(s, u.x, u.y, owner.x, owner.y);
  }
  function canGround(s, u, owner, h) {
    return canReact(s, u, owner, h) && (u.orgonite ?? 0) >= 1 && !liveTowers(s.arena?.objects).some((o) => o.side === u.side);
  }
  // h: { hasSight, log, contains(x, y) }. Returns the tower raised, or null.
  function groundTheDream(s, owner, h) {
    if (!owner || !s?.arena) return null;
    for (const id of initiative(s)) {
      const u = s.actors[id];
      if (!canGround(s, u, owner, h)) continue;
      const at = groundSite(s, owner, { contains: h.contains });
      if (!at) return null;   // no open tile beside the dreamer: nobody can drop it, and nothing is spent
      u.reaction -= 1;
      u.orgonite -= 1;
      u.tempoDebt = (u.tempoDebt || 0) + REACT.debt;
      const tower = makeTower(s, u, at[0], at[1]);
      s.arena.objects = s.arena.objects || [];
      s.arena.objects.push(tower);
      h.log(s, { kind: "orgoniteGround", actor: u.id, target: owner.id, tiles: [at],
        text: `${u.name} recognises the dream at once and grounds it: an orgonite tower drops beside ${owner.name} at (${at[0]},${at[1]}).`,
        why: [COPY.groundWhy, COPY.groundField] });
      return tower;
    }
    return null;
  }

  // Slice S2: the dream opened and no tower dropped (one stands already, no open tile, or no puck). The first drilled unit in
  // initiative order that can pay for the Orgonite Lance fires it at the dreamer, unannounced: its full bar and ΦF now, its AP as
  // next-turn debt. One answer to a dream. The Lance's own rules decide the rest (range, the woven workstation). Like a silent
  // Lance on its own turn, the shot gives its target no answer (engine/window.js openReactionWindow). A unit the player commands is never made to spend its bar unasked.
  // h: { hasSight, log, abilities(u), def(id), apCost(def), commanded(u), cast(u, ability, at), ultimateFired(u) }. Returns the unit that fired, or null.
  function lanceTheDream(s, owner, h) {
    if (!owner || !s?.arena) return null;
    const id = REACT.lance, def = h.def(id), bar = s.rules.ultimateChargeMax ?? 100;
    if (!def) return null;
    const ap = h.apCost(def), pf = def.cost || 0;
    for (const uid of initiative(s)) {
      const u = s.actors[uid];
      if (!canReact(s, u, owner, h) || h.commanded(u) || !h.abilities(u).includes(id)) continue;
      if ((u.ultimateCharge || 0) < bar || (u.pf || 0) < pf || (u.tempoDebt || 0) + ap > (s.rules.maxTempoDebt ?? 100)) continue;
      const paid = { reaction: u.reaction, ultimateCharge: u.ultimateCharge, pf: u.pf, tempoDebt: u.tempoDebt || 0 }, at = s.log.length;
      u.reaction -= 1; u.ultimateCharge -= bar; u.pf -= pf; u.tempoDebt = paid.tempoDebt + ap;   // paid first, so whatever the shot sets off reads the purse as it now stands
      h.log(s, { kind: "orgoniteLance", actor: u.id, target: owner.id, tiles: [[owner.x, owner.y]],
        text: `${u.name} recognises the dream at once and answers with the Orgonite Lance.`, why: [COPY.lanceWhy(ap, pf)] });
      if (h.cast(u, id, [owner.x, owner.y])) { Object.assign(u, paid); s.log.length = at; continue; }   // refused (out of range, no workstation): nothing is spent or said
      h.ultimateFired(u);
      return u;
    }
    return null;
  }

  return { RULES, CHARM, COPY, REACT, drilled, armDrilled, groundTheDream, lanceTheDream, liveTowers, inField, ground, teleportBlocked, relocatedHitMul, extraTicks, dreamDamageMul, charmDamageMul, charmChoice, plantError, plantSites, makeTower };
});
