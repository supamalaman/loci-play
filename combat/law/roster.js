"use strict";
// The law as one institution (claude-law-institution-spec LI1; Mala, 2026-12-23, R-20261223-87): one roster of who serves
// where, and one way of sending help. Backup (engine/civilians.js respond), dispatch (law/dispatch.js arrive) and the hero
// call (police/police.js turnStart) all go through send(); each keeps its own limit on how often it calls.
//   BRANCHES                     → branch → rows { id, job, leads }: who serves, what they do there, the order they take command
//   idsOf(branch)                → who serves in one
//   lawIds()                     → the police and FBI rows without the Detective (modes/scenarios-data.js LAW)
//   isPolice(u) / onDuty(u)      → police by the roster; and on duty when standing with the civilians or on the Heist's "police" side.
//                                  Only an officer on duty keeps to the wanted: one on the player's or the enemy's side fights like anybody.
//                                  An FBI agent sent with a warrant is on duty too (LI4).
//   canArrest(u)                 → false for a Patrol Officer, who holds and never arrests
//   responders(reason, opts)     → who comes for what, in order: the first name leads the row
//   cameFor(s, id, sent, reason) → "{Who} came for {name}: {reason}."; hudLine(s) → the same, on the round it happens
//   takeRound(s, H)              → the Heist: the police want whoever of the crew has the take
//   openEdge(s, H)               → the edge tiles somebody can walk in on
//   send(s, H, call)             → seats the bodies, returns the ones placed, writes one row in s.law.responses
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatRoster = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // job: arrest (reaches the wanted and cuffs), hold (keeps the wanted from moving), cover (stays back and shoots).
  // leads: 1 takes command first, then 2; 0 never leads. A row with `title` serves under that name and not the character's.
  const BRANCHES = {
    police: [{ id: "detective", job: "cover", leads: 1 }, { id: "police_officer", job: "arrest", leads: 2 }, { id: "policeOfficer", job: "hold", leads: 0 }],
    fbi: [{ id: "fbi_agent", job: "arrest", leads: 1 }, { id: "tactical_operative", job: "cover", leads: 2 }],
    military: [{ id: "soldier", title: "Special Operations Officer", job: "hold", leads: 1 }, { id: "heavy_soldier", job: "hold", leads: 2 }],   // neither can cuff (police pursuit PP2)
    antiDreamUnit: [{ id: "navy_officer", job: "hold", leads: 1 }, { id: "tech_fighter", job: "hold", leads: 2 }],   // PP3, separate from the seven
    department: [],   // the seven choose their own lineup: claude-department-agents-spec#DA1 adds the rows
  };
  const idsOf = (branch) => (BRANCHES[branch] || []).map((r) => r.id).filter(Boolean);
  // Who a scenario's random foes leave out. The Detective, a Street fighter, stays in those draws.
  const lawIds = () => [...idsOf("police"), ...idsOf("fbi")].filter((id) => id !== "detective");

  const rowOf = (u) => (u && BRANCHES.police.find((r) => r.id === u.character)) || null;
  const isPolice = (u) => !!rowOf(u);
  const onWarrant = (u) => u?.eventRole === "warrant" && u.side === "civilian";
  const onDuty = (u) => (isPolice(u) && (u.side === "civilian" || u.side === "police")) || onWarrant(u);
  const canArrest = (u) => rowOf(u)?.job !== "hold";

  // Who comes (R-20261223-89, R-20261223-98 D3). A civilian still within reach of whoever hurt them needs the line held first;
  // anybody already wanted needs the cuffs first. Three seats when an officer was hurt, two otherwise; backup asks for one.
  const RULES = { dangerTiles: 4, seats: 2, seatsOfficerHarmed: 3 };
  function responders(reason, { danger = false, seats = reason === "officerHarmed" ? RULES.seatsOfficerHarmed : RULES.seats } = {}) {
    const first = reason === "harm" && danger ? ["policeOfficer", "police_officer"] : ["police_officer", "policeOfficer"];
    return [...first, "detective"].slice(0, seats);
  }
  const REASONS = { harm: "harming a civilian", officerHarmed: "attacking an officer", take: "having the take", villain: "villainy", call: "a call to the precinct", questioning: "questioning", warrant: "an open warrant" };
  const BANNER = { police: "Police", fbi: "FBI", military: "Military" };
  const titled = (u) => Object.values(BRANCHES).some((rows) => rows.some((r) => r.id === u.character && r.title === u.name));
  const listed = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  function cameFor(s, H, ids, targetId, reason) {
    const title = (u) => { const t = H.C.characters[u.character]?.name; return t && t !== u.name && !titled(u) ? `${u.name} (${t})` : u.name; };
    return `${listed(ids.map((id) => s.actors[id]).filter(Boolean).map(title))} came for ${s.actors[targetId]?.name || "somebody gone"}: ${REASONS[reason] || "the court's sentence"}.`;
  }
  // The banner's copy of that line, for the round they walk in.
  function hudLine(s, C) {
    const wanted = (q) => !!s.actors[q.target] && !s.actors[q.target].defeated;   // nobody left to want: no banner
    const r = (s.law?.responses || []).filter((q) => (q.arrivesRound ?? q.round) === s.round && q.members.some((id) => s.actors[id]) && wanted(q)).at(-1), t = r && s.actors[r.target];
    return r ? { text: `${BANNER[r.branch] || "Help"} · for ${t.name}`, title: cameFor(s, { C }, r.members, r.target, r.reason) } : null;
  }

  // The Heist: its police want whoever has the take. The first of the crew still standing has it when they walk in; when that one
  // falls, gets away or is held, the next in line does.
  const held = (u) => !!u.status?.detained && (u.status.detained.until == null || u.status.detained.until >= u.ownerTurns);
  const hasTake = (s) => Object.values(s.actors).find((u) => /^theme-foe-/.test(u.id) && !u.defeated && !u.notArrived && !u.escaped && !u.persuaded && !held(u)) || null;
  function takeRound(s, H) {
    if (s.themedBattle !== "heist" || s.outcome) return;
    const squad = Object.values(s.actors).filter((u) => u.side === "police" && onDuty(u) && !u.defeated && !u.notArrived), who = squad.length ? hasTake(s) : null;
    if (!who) return;
    const law = (s.law ||= {}), before = law.take;
    for (const u of squad) if (!u.hunting || u.hunting === before) Object.assign(u, { hunting: who.id, forceTarget: who.id, forceTargetUntil: 999 });   // an officer with a case of their own keeps it until it closes
    law.take = who.id;
    if (before === who.id) return;
    if (before) { H.log(s, { kind: "faction", actor: who.id, text: `${who.name} has the take now, and the police want them for it.` }); return; }
    const members = squad.map((u) => u.id);
    (law.responses ||= []).push({ round: s.round, branch: "police", reason: "take", target: who.id, by: null, side: "police", members, arrivesRound: null });
    H.log(s, { kind: "faction", actor: members[0], target: who.id, text: cameFor(s, H, members, who.id, "take"), why: ["Officers on duty go only for the wanted, for thieves, and for a side that has attacked an officer or a civilian."] });
  }

  // Arrival uses the ordinary movement rules: blocking terrain, anybody standing there (fighters and wild units alike) and
  // standing barriers all close a tile (PD-01; until LI1 only dispatch asked about the last two).
  function openEdge(s, H) {
    const open = (x, y) => {
      if (x < 0 || y < 0 || x >= s.arena.w || y >= s.arena.h || H.tileAt(s, x, y).blocksMove || H.unitAt(s, x, y)) return false;
      const wall = H.barrierAt(s, x, y); return !wall || !!wall.passable;
    };
    const out = [];
    for (let x = 0; x < s.arena.w; x++) for (const y of [0, s.arena.h - 1]) if (open(x, y)) out.push([x, y]);
    for (let y = 1; y < s.arena.h - 1; y++) for (const x of [0, s.arena.w - 1]) if (open(x, y)) out.push([x, y]);
    return out;
  }
  const away = (at, p) => Math.abs(at[0] - p[0]) + Math.abs(at[1] - p[1]);
  // One tile a seat, taken out of the pool as it is given: the nearest to `near`, or with `surround` the second seat opposite the first.
  function places(s, H, near, count, surround) {
    const pool = openEdge(s, H).sort((p, q) => away(p, near) - away(q, near)), out = [];
    while (pool.length && out.length < count) {
      if (surround && out.length) pool.sort((p, q) => away(q, out[0]) - away(p, out[0]));
      out.push(pool.shift());
    }
    return { spots: out, remaining: pool };
  }

  const copy = (v) => JSON.parse(JSON.stringify(v));
  const NO_STATUS = ["guard", "ward", "parry", "membrane", "anchor", "stun", "entangled", "immovable", "exposed", "attention", "rangeBuff", "tippingPoint", "ambush", "catharsis", "drowning"];
  // What a body has when nobody's is copied (PD-02: no form, focus, summon or other lifecycle flag can leak across).
  const blank = () => ({ arrivesFor: null, summonGroup: null, beliefStrength: 0, beliefSummonUsed: false, birdMountain: { charge: 0, red: null, feast: null, vows: {} }, bossAbilityIds: [],
    bristleconeUsed: false, earthStock: 0, flowOn: false, focus: null, heldFragments: [], inspiredBy: {}, lanyardUsed: false, lastChargeConcept: null, lastDamageType: null, lastRecoverTurn: -99,
    lastTechniqueConcept: null, pendingSwap: null, perkApAdd: 0, quickenedSpent: {}, teleology: { heading: null, phiDebt: 0, servings: {} }, titles: [], walkedThisTurn: 0, waterContact: null, waterDepth: "dry", waterSafeAt: null });
  // The one body. A seat says what is its own: id, name, life, pockets, role, sprite, gun, and `with` for fields only that caller sets.
  // Their traits, and what those change, are settled the way battle start settles them (engine.js create), so somebody the law sends is the
  // same person whichever way they come in (R-20261224-03 D12). Their life is the number the seat names. They walk in ready to react.
  // A caller that has always started from the player's fresh body passes `from`; anybody else starts from nothing.
  function body(s, H, seat, at, { target, side, arrivesRound }) {
    const row = H.C.characters[seat.who], config = !row.primary && row.configs?.length ? copy(row.configs[0]) : null;   // a row with only configs takes its first, as the engine seats one (loop 1a2a80a6039)
    const ch = config ? { ...row, ...config, name: row.name } : row, later = arrivesRound != null;
    const drawn = H.insightRules?.profileTraitIds?.(seat.who, s.seed) || [], traits = [...new Set([...(ch.traits || []), ...drawn])];
    const { passives, traitMods } = H.traitPassives(drawn, {}, { seed: s.seed, characterKey: seat.who });
    const maxPF = s.rules.maxPF + (passives.maxPFAdd || 0), soul = H.soulMaxFor(s.rules, ch.soulKind, seat.who, traits);
    return Object.assign(seat.from ? H.freshBody(seat.from, s) : blank(), {
      id: seat.id, character: seat.who, name: seat.name || ch.name, category: seat.category || "civilian", side, sprite: seat.sprite || ch.sprite,
      ai: seat.who, controller: "ai", posture: "aggressive", permanentAlly: false, selectedConfig: config,
      x: at[0], y: at[1], maxLF: seat.life, lf: seat.life, pf: maxPF, maxPF, ultimateCharge: 0,
      primary: ch.primary, secondary: ch.secondary, reserve: [], reserveSlots: 0, lens: copy(ch.lens || {}), level: 1, xp: 0, proficiency: 1,
      traits, passives, beliefStrength: traitMods.beliefStrength || 0, orgonite: null, gun: H.gunMagazine(passives, seat.id, null, seat.gun ? { gun: seat.gun } : ch).gun, abilities: [], aiAbilities: null, learned: [], inventory: [], inventoryCapacity: (seat.pockets ?? 2) + (passives.battleSlotsAdd || 0),
      reaction: s.rules.reactionsPerRound, ownerTurns: 0, boss: null, size: null, massive: false, tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0,
      moved: false, acted: false, guardUsedThisTurn: false, defeated: later, notArrived: later, arrivesRound: arrivesRound ?? null,
      eventActor: !!seat.role, eventRole: seat.role || null, aggressive: true, persuaded: false, standDownUntil: null, willpower: 10, maxWillpower: 10,
      hunting: target, forceTarget: target, forceTargetUntil: 999,
      vows: [], rite: null, riteAugment: null, inspiration: 0, role: null, audition: null, typecast: null, bond: null, soul, maxSoul: soul, soulKind: ch.soulKind || null, husk: false,
      status: Object.fromEntries(NO_STATUS.map((k) => [k, null])),
    }, later ? { arrivesFor: target } : {}, seat.with || {});
  }

  // call: { branch, reason, target, seats, side, near, arrivesRound, by, surround, together, canPlace }. target: the id they are after. near: the unit
  // or tile the first seat is closest to. arrivesRound: null walks in now, a round number waits for it. by: who called.
  function send(s, H, { branch, reason, target, seats, side = "civilian", near, arrivesRound = null, by = null, surround = false, together = false, canPlace = null }) {
    const wanted = seats.filter((q) => H.C.characters[q.who] && !s.actors[q.id]);
    const { spots, remaining } = places(s, H, Array.isArray(near) ? near : [near.x, near.y], wanted.length, surround), sent = [];
    // Check all seats before adding anyone. A pursuit can also require a reachable exit
    // on the remaining edge. On refusal no unit, puck, insight or response is recorded.
    if (together && spots.length < seats.length) return [];
    if (canPlace && !canPlace(spots, remaining)) return [];
    spots.forEach((at, i) => {
      const a = body(s, H, wanted[i], at, { target, side, arrivesRound }), id = a.id;
      s.actors[id] = a;
      H.armDrilledPucks(s, [a]);   // a drilled arrival gets their one puck; a clone still gets none
      if (H.insightRules) { const deck = H.insightRules.buildDeck({ key: a.character, kind: "character" }, { seed: s.seed }); s.insight.decks[id] = deck; s.insight.knowledge[id] = H.insightRules.spawnKnowledge(deck); }   // somebody to Observe, as at battle start
      if (!a.notArrived) H.wheelhouseSettle?.(s, a, H.C.characters[a.character]);   // a hotbuild badge rolls on arrival, like any NPC spawn (W0a)
      if (!s.order.includes(id)) s.order.push(id);
      s.disclosures[id] = {}; s.knowledge[id] = {}; s.observedAbilities[id] = [];
      if (!a.notArrived) for (const other of Object.keys(s.actors)) {
        (s.knowledge[other] ||= {})[id] ||= { secondary: true, lens: true, abilities: {} };
        if (other !== id) s.knowledge[id][other] = { secondary: true, lens: true, abilities: {} };
      }
      if (side === "civilian") { const civ = (s.civilians ||= { hostileTo: [], members: [] }); if (!civ.members.includes(id)) civ.members.push(id); }
      sent.push(a);
    });
    if (sent.length) ((s.law ||= {}).responses ||= []).push({ round: s.round, branch, reason, target, by, side, members: sent.map((a) => a.id), arrivesRound });
    return sent;
  }
  return { BRANCHES, RULES, idsOf, lawIds, isPolice, onDuty, onWarrant, canArrest, responders, cameFor, hudLine, takeRound, openEdge, send };
});
