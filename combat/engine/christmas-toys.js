"use strict";
// The Toymaker trait and the toys it winds up (muse-christmas-villains-daughter-spec CVD1t; R-20261219-44, R-20261219-48; numbers in
// content.js rules.christmas.toys). Father and daughter hold the trait. A player who has imitated it until it
// no longer fades can use it too, at the same price and limits (CVD1t2; R-20261219-52); a copy that still fades does nothing. The limits are one count to a side,
// s.toys[side] = { called, round, inRound }, so father and daughter share it. A toy is a plain machine: not a dream, a summon or a
// person, so it leaves no bead, body, loot or experience. At 0 LF it winds down, and when no Toymaker is left they all do.
// First version by Turnbuckle BD. A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).christmasToys = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const TRAIT = "toymaker", NAME = "Wind-Up Toy", BLOW = "tinPunch";
  const up = (u) => !!u && !u.defeated && !u.escaped && !u.notArrived;
  const is = (u) => !!u?.toy;
  // A small party meets fewer toys (R-20261219-72). Who counts is settled when the fight opens, so a friend who falls later does not change the limits.
  const rules = (s) => { const R = s.rules?.christmas?.toys || null; return R?.few && s.toysFew ? { ...R, ...R.few } : R; };
  const standing = (s, side) => Object.values(s.actors).filter((u) => is(u) && u.side === side && up(u));
  const family = (a) => H.Christmas.is(a) || H.Christmas.isDaughter(a);
  // The player's own Toymaker, once imitation has made it permanent (account/imitation.js; engine.js s.imitation.permanent).
  // Their projected soul is still them, and the husk it leaves behind keeps a standing toy wound.
  const learned = (s, a) => (a?.id === "player" || a?.soulOf === "player") && (s.imitation?.permanent || []).includes(TRAIT) && H.hasTrait(a, TRAIT);
  const inFight = (u) => up(u) && !u.routed && !u.persuaded && !u.husk;
  // Whether this one keeps the toys wound. In his own fight that is him: once he is out of it, his daughter's trait winds no more.
  function winds(s, a) {
    const mine = learned(s, a);
    if (!(family(a) || mine) || !inFight(mine ? { ...a, husk: false } : a)) return false;
    const v = H.Christmas.villain(s);
    return !v || v.side !== a.side || inFight(v);
  }
  function ready(s, a) {
    const R = rules(s), no = (reason) => ({ ok: false, reason });
    if (!R || !a || !H.hasTrait(a, TRAIT)) return no("Only a Toymaker can wind up a toy.");
    if (!family(a) && !learned(s, a)) return no("This Toymaker is a copy that still fades. Practise it until it is yours, and the toys will answer.");
    if (!winds(s, a)) return no("The toys have stopped for good.");
    const n = s.toys?.[a.side] || { called: 0, round: 0, inRound: 0 };
    if (!R.maxTotal) return no("There are no toys in a fight with so small a party.");
    if (standing(s, a.side).length >= R.maxAlive) return no(R.maxAlive === 1 ? "A toy is standing already." : `${R.maxAlive} toys are standing already.`);
    if (n.called >= R.maxTotal) return no(`No toys are left: ${R.maxTotal} ${R.maxTotal === 1 ? "has" : "have"} been wound up this battle.`);
    if (n.round === s.round && n.inRound >= R.perRound) return no(`Only ${R.perRound} toy can be wound up a round.`);
    if (a.tempo < R.ap) return no(`Winding up a toy needs ${R.ap} action points.`);
    return { ok: true, ap: R.ap };
  }
  // The open tile beside them that is nearest a foe, so a new toy stands in front.
  function spot(s, a) {
    const foes = Object.values(s.actors).filter((u) => up(u) && u.side !== a.side), tiles = new Map();
    for (const [fx, fy] of H.footprint(a)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tiles.set(`${fx + dx},${fy + dy}`, [fx + dx, fy + dy]);
    const far = ([x, y]) => Math.min(99, ...foes.map((u) => H.dist(s, x, y, u.x, u.y)));
    return [...tiles.values()].filter((t) => H.broodOpen(s, a, t)).sort((p, q) => far(p) - far(q) || p[1] - q[1] || p[0] - q[0])[0] || null;
  }
  function stand(s, a, at, text) {
    const R = rules(s), id = `toy-${a.side}-${(s.toysMade = (s.toysMade || 0) + 1)}`, known = () => ({ secondary: false, lens: false, abilities: {} });
    s.actors[id] = { id, name: NAME, character: "wind_up_toy", monster: "windUpToy", toy: { by: a.id }, side: a.side, sprite: "living-toy", ai: null, controller: "ai", posture: "aggressive",
      primary: "elasticity", secondary: null, reserve: [], reserveSlots: 0, pendingSwap: null, lens: {}, learned: [BLOW], abilities: [], aiAbilities: null, traits: ["robot"], titles: [], passives: {}, conditions: {},
      x: at[0], y: at[1], lf: R.lf, maxLF: R.lf, pf: s.rules.maxPF, maxPF: s.rules.maxPF, ultimateCharge: 0, level: 1, xp: 0, proficiency: 1, boss: null, size: null, massive: false,
      reaction: 0, moved: false, acted: false, tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0, guardUsedThisTurn: false, ownerTurns: 0, lastRecoverTurn: -99,
      status: { guard: null, ward: null, parry: null, membrane: null, anchor: null, stun: null, entangled: null }, inventory: [], inventoryCapacity: 0, lanyardUsed: false, bristleconeUsed: false, lastDamageType: null, noXp: true, defeated: false };
    s.disclosures[id] = {}; s.knowledge[id] = {}; if (s.observedAbilities) s.observedAbilities[id] = [];
    if (H.insightRules) { const deck = H.insightRules.buildDeck({ key: "wind_up_toy", kind: "character", fixed: true }, { seed: s.seed }); s.insight.decks[id] = deck; s.insight.knowledge[id] = H.insightRules.spawnKnowledge(deck); }
    for (const other of Object.values(s.actors)) if (other.side !== a.side) { (s.knowledge[other.id] ||= {})[id] = known(); s.knowledge[id][other.id] = known(); }
    H.standAfter(s, id, a.id);
    H.log(s, { kind: "toy", actor: id, target: a.id, arrived: true, tiles: [at], text });
  }
  // The action (actions-summons.js monsterSummon, act.toy). Returns an error string with nothing spent, or undefined.
  function call(s, a, act) {
    const may = ready(s, a); if (!may.ok) return may.reason;
    const at = Array.isArray(act.tiles) && act.tiles.length === 1 && Array.isArray(act.tiles[0]) ? act.tiles[0] : null;
    if (!at || !H.broodOpen(s, a, at)) return "Choose an open tile beside the Toymaker.";
    const spend = H.spendTempo(s, a, may.ap, "Wind Up a Toy"); if (spend) return spend;
    const was = s.toys?.[a.side], called = (was?.called || 0) + 1;
    s.toys = { ...(s.toys || {}), [a.side]: { called, round: s.round, inRound: was?.round === s.round ? was.inRound + 1 : 1 } };
    stand(s, a, at, `${a.name} winds up a ${NAME} (${called} of ${rules(s).maxTotal}).`);
    return undefined;
  }
  function candidate(s, a) {
    const at = ready(s, a).ok ? spot(s, a) : null;
    return at ? { type: "monsterSummon", toy: true, actor: a.id, tiles: [at] } : null;
  }
  // What the player's menu shows: null without the trait, else whether a toy can be called now, where it would stand and why not.
  function option(s, a) {
    if (!a || !rules(s) || !H.hasTrait(a, TRAIT)) return null;
    const may = ready(s, a), at = may.ok ? spot(s, a) : null;
    return { ap: rules(s).ap, ok: !!at, tiles: at ? [at] : null, why: may.ok ? (at ? "" : "There is no open tile beside you.") : may.reason };
  }
  // The real fight opens with `start` toys beside him, and they do not count towards maxTotal.
  function open(s) {
    const v = H.Christmas.villain(s), all = rules(s);
    if (!s.christmas || !all || s.toysMade || !v || !winds(s, v)) return;
    if (all.few && Object.values(s.actors).filter((u) => up(u) && u.side === "player" && !u.summon && !u.companion).length <= all.few.party) s.toysFew = true;   // a summon, a pet or a bystander is nobody's third fighter
    const R = rules(s);
    for (let i = 0; i < R.start; i++) { const at = spot(s, v); if (at) stand(s, v, at, `A ${NAME} stands beside ${v.name}.`); }
  }
  // All a toy does: walk at the nearest foe and punch, until its points are spent.
  function decide(s, a) {
    const end = { type: "end", actor: a.id }, can = (act) => H.apply(s, act, { preview: true }).ok, far = (x, y, u) => H.dist(s, x, y, u.x, u.y);
    const foes = H.Christmas.foes(s, a).sort((p, q) => far(a.x, a.y, p) - far(a.x, a.y, q) || p.lf - q.lf || (p.id < q.id ? -1 : 1));
    if (!foes.length) return end;
    for (const u of foes) { const hit = { type: "ability", actor: a.id, ability: BLOW, target: [u.x, u.y] }; if (far(a.x, a.y, u) <= 2 && can(hit)) return hit; }
    const near = ([x, y]) => Math.min(...foes.map((u) => far(x, y, u))), here = near([a.x, a.y]);
    const steps = here <= 1 ? [] : H.moveOptions(s, a.id).map((o) => o.to).filter((to) => near(to) < here).sort((p, q) => near(p) - near(q) || p[1] - q[1] || p[0] - q[0]);
    for (const to of steps) { const go = { type: "move", actor: a.id, to }; if (can(go)) return go; }
    return end;
  }
  // checkOutcome calls this before the sides are judged, so every way down passes here. A fallen toy has wound down, and the fall's
  // own line says so; with no Toymaker left the rest stop too. All of them have left the field: no body, no experience.
  function settle(s) {
    if (!s.toysMade) return;
    const leave = (u) => { Object.assign(u, { defeated: true, escaped: true, leaveReason: "it winds down", tempo: 0 }); };
    for (const u of Object.values(s.actors)) if (is(u) && u.defeated && !u.escaped) {
      leave(u); let told = false;
      for (let i = s.log.length - 1; i >= 0 && s.log[i].round === s.round; i--) if (s.log[i].kind === "defeat" && s.log[i].target === u.id) { s.log[i] = { ...s.log[i], kind: "toy", fell: true, text: `${u.name} winds down.` }; told = true; }   // not a "defeat" row: engine.js report() pays experience for each of those
      if (!told) H.log(s, { kind: "toy", fell: true, target: u.id, text: `${u.name} winds down.` });
    }
    for (const side of new Set(Object.values(s.actors).filter(is).map((u) => u.side))) {
      const left = standing(s, side);
      if (!left.length || Object.values(s.actors).some((u) => u.side === side && winds(s, u))) continue;
      for (const u of left) { leave(u); H.spiritGone?.(s, u); }
      H.log(s, { kind: "toy", actor: left[0].id, stopped: true, tiles: left.map((u) => [u.x, u.y]), text: left.length > 1 ? "With nobody left to wind them, the toys wind down." : "With nobody left to wind it, the toy winds down." });
    }
  }
  return { ChristmasToys: { TRAIT, is, rules, standing, winds, ready, spot, call, candidate, option, open, decide, settle } };
});
