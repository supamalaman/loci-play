"use strict";
// Kaipo (muse-kaipo-spec KA1; R-20261213-72, -73). Mala's friend, who died on 2026-12-13: "he was always happy to see me".
// He opens a fight beside the player, curls up beside whoever rests, nibbles the garden plants, and at 0 LF he falls asleep.
// He is never a foe's pick, never holds a battle open, never runs, and nothing here may say that he died.
// Numbers and lines: content.js rules.companions.kaipo. A part of the Concept Combat engine: engine.js installs it with the host object H.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).kaipo = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const ID = "kaipo", BESIDE = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  // Where he fights: random encounters, the scenarios rolled on them, and the open battles. Anywhere else (boss rush, sealed and ship
  // fights, trials, quiet teaching duels) he waits, and greets the player on the results screen.
  const JOINS = ["randomEncounter", "rosterScrimmage", "warfare", "firstWall", "gapCourt"];
  const is = (u) => u?.companion?.key === ID;
  const rules = (s) => s.rules.companions?.[ID] || {};
  const nudge = (s, u) => is(u) ? { potency: rules(s).nudge } : null;   // engine/actions-strike.js: his touch has its own strength
  const of = (s) => Object.values(s.actors).find(is) || null;
  const line = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const open = (s, x, y) => {
    if (!H.inside(s, x, y) || H.actorAt(s, x, y) || H.barrierAt(s, x, y) || (s.wild || []).some((m) => m.form === "unit" && m.x === x && m.y === y)) return false;
    const t = H.tileAt(s, x, y); return !t.blocksMove && !(t.hazard > 0) && !H.waterAt(s, x, y);
  };
  const livingPlant = (o) => o.kind === "plant" && !o.dead && !(o.hp <= 0);

  function stand(s, opts) {
    const owner = s.actors[s.modeSetup?.hero || "player"], def = rules(s); if (!owner || of(s)) return null;
    const spots = BESIDE.map(([dx, dy]) => [owner.x + dx, owner.y + dy]).filter(([x, y]) => open(s, x, y) && Math.abs(H.heightAt(s, x, y) - H.heightAt(s, owner.x, owner.y)) <= 1);
    const clear = spots.filter(([x, y]) => !(s.arena.objects || []).some((o) => o.x === x && o.y === y)), pick = clear.length ? clear : spots;   // on clear ground if there is any, not in a bush
    // Never in the way: of those, the spot that leaves his person the most tiles to walk to (on a ledge, the one way down stays free).
    const free = pick.map(([x, y]) => { const t = structuredClone(s); t.actors[`companion-${ID}`] = { ...structuredClone(owner), id: `companion-${ID}`, x, y }; return H.movePaths(t, t.actors[owner.id], H.moveBudgetFor(t, t.actors[owner.id])).dist.size; });
    const at = pick[free.indexOf(Math.max(...free))];
    if (!at) return null;
    const k = H.freshBody(owner, s), id = `companion-${ID}`;
    Object.assign(k, { id, name: def.name, character: ID, sprite: def.sprite, side: owner.side, controller: "ai", ai: "ally", category: null, posture: "protective", permanentAlly: false, selectedConfig: null,
      companion: { owner: owner.id, key: ID, turnsLeft: null }, x: at[0], y: at[1], maxLF: def.lf, lf: Math.min(def.lf, Math.max(1, opts.lf ?? def.lf)), pf: s.rules.maxPF, maxPF: s.rules.maxPF, ultimateCharge: 0,
      primary: null, secondary: null, reserve: [], reserveSlots: 0, lens: {}, traits: [], titles: [], passives: {}, abilities: [], aiAbilities: [], learned: [], orbs: [], inventory: [], inventoryCapacity: 0, reaction: 0,
      form: null, ownerTurns: 0, boss: null, size: null, massive: false, moved: false, acted: false, tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0,
      guardUsedThisTurn: false, defeated: false, notArrived: false, arrivesRound: null, eventActor: false, eventRole: null, aggressive: false, persuaded: false, standDownUntil: null, perkMods: null, perkApAdd: 0, widenedPalace: 0 });
    s.actors[id] = k; s.order.splice(s.order.indexOf(owner.id) + 1, 0, id);
    s.disclosures[id] = {}; s.knowledge[id] = {}; s.observedAbilities[id] = [];
    for (const other of Object.keys(s.actors)) if (other !== id) { (s.knowledge[other] ||= {})[id] ||= { secondary: true, lens: true, abilities: {} }; s.knowledge[id][other] = { secondary: false, lens: false, abilities: {} }; }
    s.kaipo = { curled: 0, nibbled: [] };
    H.log(s, { kind: "companion", actor: id, target: owner.id, arrived: true, tiles: [at], text: def.hello });
    return k;
  }

  // Nobody's way is blocked by him or by the Tourist (R-20261214-08): engine.js paths() walks any unit through their tile at the normal
  // price, and noStops then takes out each tile where the walker's body would end on one of them. Blows, shots and route techniques ask nothing here.
  const lets = (u) => is(u) || !!H.Tourist?.is(u);
  function noStops(s, mover, dist, goal) {
    const w = mover?.size?.w || 1, h = mover?.size?.h || 1;
    for (const u of Object.values(s.actors)) if (u !== mover && !u.defeated && lets(u))
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (!(goal && goal[0] === u.x - dx && goal[1] === u.y - dy)) dist.delete(H.key(u.x - dx, u.y - dy));
  }
  // The move action's reason for a tile one of them stands on.
  const stopRefusal = (s, a, x, y) => { const u = H.actorAt(s, x, y); return u && u !== a && lets(u) ? `${u.name} is there. You can walk past, but not stop on that tile.` : null; };

  // Battle start (engine.js create): the pets. opts.kaipo: true or { lf } asks for him; false means he waits; absent (every sim) leaves him out.
  function petsArrive(s, opts) {
    if (opts.kaiba || (opts.randomizeNPCs && opts.kaiba !== false && H.seededChance(`${s.seed}:kaiba:arrives`) < 0.15))
      H.Kaiba.spawn(s, { tileAt: H.tileAt, actorAt: H.actorAt, barrierAt: H.barrierAt, log: H.log, seededChance: H.seededChance }, typeof opts.kaiba === "object" ? opts.kaiba : {});
    if (opts.kaipo == null) return;
    const apart = opts.kaipo === false || !JOINS.includes(s.encounter) || opts.bossRush || opts.sealedFight || opts.tandemTrial || s.film;
    if (apart || !stand(s, typeof opts.kaipo === "object" ? opts.kaipo : {})) s.kaipo = { waits: true };
  }

  // What his curl mends: 2 more for each rank of Good Company his own person holds (KAp).
  const curlOf = (s, k) => rules(s).curl + rules(s).curlPerRank * (s.actors[k.companion.owner]?.perkMods?.ranks?.goodCompany || 0);
  // Somebody on his side rested (recover, meditate, take a knee): he steps over if he is close and curls up beside them. Once a round.
  function rested(s, a) {
    const k = of(s), def = rules(s); if (!k || k.defeated || a === k || a.defeated || a.side !== k.side || s.kaipo.curled === s.round) return;
    if (H.dist(s, k.x, k.y, a.x, a.y) > 1) {
      if (H.dist(s, k.x, k.y, a.x, a.y) > def.curlWithin || k.status.stun || k.status.entangled || k.status.grappled || k.status.lockMove) return;
      const at = BESIDE.slice(0, 4).map(([dx, dy]) => [a.x + dx, a.y + dy]).find(([x, y]) => open(s, x, y) && H.dist(s, k.x, k.y, x, y) <= 1 && Math.abs(H.heightAt(s, x, y) - H.heightAt(s, k.x, k.y)) <= 1);
      if (!at) return;
      [k.x, k.y] = at;
    }
    s.kaipo.curled = s.round;
    const curl = curlOf(s, k), gain = Math.max(0, Math.min(curl, a.maxLF - a.lf)); a.lf += gain;
    H.log(s, { kind: "heal", actor: k.id, target: a.id, kaipo: "curl", amount: gain, tiles: [[a.x, a.y]], text: line(gain ? def.curls : def.curlsWell, { name: a.name, n: gain }), why: [line(def.curlWhy, { n: curl, r: def.curlWithin })] });
  }

  // His own turn ends: hurt, and beside a living plant he has not tried yet, he has a nibble. The plant is not harmed.
  const bites = (s, k) => (s.arena.objects || []).filter((o) => livingPlant(o) && !s.kaipo.nibbled.includes(o.id));
  function turnEnd(s, k) {
    const def = rules(s); if (k.defeated || k.lf >= k.maxLF) return;
    const o = bites(s, k).find((p) => H.dist(s, k.x, k.y, p.x, p.y) <= 1); if (!o) return;
    const gain = Math.min(def.nibble, k.maxLF - k.lf); k.lf += gain; s.kaipo.nibbled.push(o.id);
    const name = H.Communion?.profile?.(o.type)?.common || o.name || o.type;
    H.log(s, { kind: "heal", actor: k.id, target: k.id, kaipo: "nibble", amount: gain, tiles: [[o.x, o.y]], text: line(def.nibbles, { plant: name, n: gain }) });
  }

  // However he reached 0 LF, he is asleep. checkOutcome calls this first, so every way down passes here; the fall's own line becomes his.
  function settle(s) {
    const k = of(s); if (!k?.defeated || k.knockedOut) return;
    k.knockedOut = true; k.lf = 0; let told = false;
    for (let i = s.log.length - 1; i >= 0 && s.log[i].round === s.round; i--) {
      const e = s.log[i]; if (e.kind !== "defeat" || e.target !== k.id) continue;
      s.log[i] = { i: e.i, round: e.round, turn: e.turn, kind: "kaipo", asleep: true, actor: k.id, target: k.id, tiles: [[k.x, k.y]], text: rules(s).sleeps }; told = true;
    }
    if (!told) H.log(s, { kind: "kaipo", asleep: true, actor: k.id, target: k.id, tiles: [[k.x, k.y]], text: rules(s).sleeps });
  }

  // His own mind: stay beside his person (beside where they fell, too), wander to a plant when he is hurt, and nudge a foe who is already beside him.
  function decide(s, k) {
    if (s.phase === "response") return { type: "respond", actor: k.id, response: "none" };
    const def = rules(s), end = { type: "end", actor: k.id, discard: true }; if (k.tempo <= 0) return end;
    const owner = s.actors[k.companion.owner] || k, d = (at, u) => H.dist(s, at[0], at[1], u.x, u.y), here = [k.x, k.y];
    const plants = k.lf < k.maxLF ? bites(s, k).filter((o) => d([o.x, o.y], owner) <= def.roam) : [];
    // Lower is better: at a plant when hurt, then within reach of a curl, then as near as a step allows.
    const cost = (at) => (plants.length && !plants.some((o) => d(at, o) <= 1) ? 2 : 0) + Math.max(0, d(at, owner) - 1);
    const now = cost(here);
    if (now > 0) {
      const safe = (to) => { const t = H.tileAt(s, to[0], to[1]); return !(t.hazard > 0) && !H.waterAt(s, to[0], to[1]); };
      const steps = H.moveOptions(s, k.id).filter((o) => cost(o.to) < now && safe(o.to)).sort((p, q) => cost(p.to) - cost(q.to) || p.tempoCost - q.tempoCost);
      for (const o of steps.slice(0, 4)) { const act = { type: "move", actor: k.id, to: o.to }, r = H.apply(s, act, { preview: true }); if (r.ok && !(r.state && r.state.actors[k.id].lf < k.lf)) return act; }
    }
    if (k.nudged !== k.ownerTurns) {
      const awake = (u) => !u.defeated && !u.notArrived && u.side === "enemy" && !u.persuaded && !u.states?.incapacitated && !u.status?.stun && !u.status?.sealedBeast && !u.husk;   // never one who has stood down or is held: a nudge could wake them
      const foe = Object.values(s.actors).find((u) => awake(u) && d(here, u) <= 1), act = foe && { type: "strike", actor: k.id, target: [foe.x, foe.y] };
      if (act && H.apply(s, act, { preview: true }).ok) return act;
    }
    return end;
  }

  // Nobody picks on him: while a foe decides, he reads as a bystander (as the Tourist does), which the foe lists already pass over.
  // While a friend decides he reads as well: a nap mends him, so nobody spends a turn's healing on him.
  const decideAll = H.aiAction;
  // Some moves score whoever stands on the tile and ask nothing about them (The Abduction, Assign the Task, a card), so a choice made at
  // someone who is to be left alone never reaches the deciding unit's lists (engine/ai.js candidates, engine/cards.js aiPick): Kaipo while a
  // foe decides, and the Tourist always (the AP, 2026-12-13), though he may still be looked at and talked to. An area on that tile stays
  // only while it also covers someone the caster fights, and never when it waits for its target's turn (Converging Routes).
  const HARM = new Set(["ability", "strike", "grapple", "playCard", "useItem"]);
  const apart = (u) => u.side === "bystander" || u.side === "civilian" || H.Tourist?.is(u);
  function spared(s, act) {
    const t = act?.target, a = s.actors[act?.actor]; if (!t || !a) return false;
    const on = Object.values(s.actors).find((u) => u !== a && !u.defeated && !u.notArrived && (t === u.id || (Array.isArray(t) && t[0] === u.x && t[1] === u.y)));
    if (!on || !(is(on) ? on.side === "bystander" : H.Tourist?.is(on) && HARM.has(act.type))) return false;
    const m = act.type === "ability" && H.ab(act.ability), area = m && m.area;
    if (!area || area.shape === "single" || m.timing === "delayed") return true;
    const tiles = H.areaTiles(s, a, m, on.x, on.y);
    return !Object.values(s.actors).some((u) => !apart(u) && !u.defeated && !u.notArrived && u.side !== a.side && tiles.some(([x, y]) => x === u.x && y === u.y));
  }
  // Whatever road a choice took here, it is not at one of them: that turn ends instead.
  const gentle = (s, who) => { const act = decideAll(s); return spared(s, act) ? { type: "end", actor: who.id } : act; };
  function aiAction(s) {
    const k = of(s), who = s.actors[H.decider(s)?.actor]; if (!who) return decideAll(s);
    if (!k || k.defeated) return gentle(s, who);
    if (who === k) return ["turn", "response"].includes(H.decider(s).kind) ? decide(s, k) : decideAll(s);   // any other question put to him gets the game's own answer: his "end" would be refused, and the battle would wait for ever
    if (who.side === k.side) { const lf = k.lf; k.lf = k.maxLF; try { return gentle(s, who); } finally { k.lf = lf; } }
    const side = k.side, Tourist = H.Tourist; k.side = "bystander"; H.Tourist = { ...Tourist, is: (u) => is(u) || !!Tourist?.is(u) };
    try { return gentle(s, who); } finally { k.side = side; H.Tourist = Tourist; }
  }
  return { petsArrive, aiAction, spared, lets, noStops, stopRefusal, Kaipo: { is, of, nudge, rested, turnEnd, settle, decide, JOINS } };
});
