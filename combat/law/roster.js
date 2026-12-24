"use strict";
// The law as one institution (claude-law-institution-spec LI1; Mala, 2026-12-23, R-20261223-87): one roster of who serves
// where, and one way of sending help. Backup (engine/civilians.js respond), dispatch (law/dispatch.js arrive) and the hero
// call (police/police.js turnStart) all go through send(); each keeps its own limit on how often it calls.
//   BRANCHES                     → branch → rows { id, job, leads }: who serves, what they do there, the order they take command
//   idsOf(branch)                → who serves in one
//   lawIds()                     → the police and FBI rows without the Detective (modes/scenarios-data.js LAW)
//   openEdge(s, H)               → the edge tiles somebody can walk in on
//   send(s, H, call)             → seats the bodies, returns the ones placed, writes one row in s.law.responses
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatRoster = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // job: arrest (reaches the wanted and cuffs), hold (keeps the wanted from moving), cover (stays back and shoots).
  // leads: 1 takes command first, then 2; 0 never leads. A row with `waits` has no character yet: that slice adds it.
  const BRANCHES = {
    police: [{ id: "detective", job: "cover", leads: 1 }, { id: "police_officer", job: "arrest", leads: 2 }, { id: "policeOfficer", job: "hold", leads: 0 }],
    fbi: [{ id: "fbi_agent", job: "arrest", leads: 1 }, { id: "tactical_operative", job: "cover", leads: 2 }],
    military: [{ id: "navy_officer", job: "cover", leads: 1, waits: "muse-police-pursuit-spec#PP5" }, { id: null, title: "Special Operations Officer", job: "arrest", leads: 2, waits: "muse-police-pursuit-spec#PP2" }, { id: "soldier", job: "hold", leads: 0 }],
    department: [],   // the seven choose their own lineup: claude-department-agents-spec#DA1 adds the rows
  };
  const idsOf = (branch) => (BRANCHES[branch] || []).map((r) => r.id).filter(Boolean);
  // Who a scenario's random foes leave out. The Detective, a Street fighter, stays in those draws.
  const lawIds = () => [...idsOf("police"), ...idsOf("fbi")].filter((id) => id !== "detective");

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
    return out;
  }

  const copy = (v) => JSON.parse(JSON.stringify(v));
  const NO_STATUS = ["guard", "ward", "parry", "membrane", "anchor", "stun", "entangled", "immovable", "exposed", "attention", "rangeBuff", "tippingPoint", "ambush", "catharsis", "drowning"];
  // What a body has when nobody's is copied (PD-02: no form, focus, summon or other lifecycle flag can leak across).
  const blank = () => ({ arrivesFor: null, summonGroup: null, beliefStrength: 0, beliefSummonUsed: false, birdMountain: { charge: 0, red: null, feast: null, vows: {} }, bossAbilityIds: [],
    bristleconeUsed: false, earthStock: 0, flowOn: false, focus: null, heldFragments: [], inspiredBy: {}, lanyardUsed: false, lastChargeConcept: null, lastDamageType: null, lastRecoverTurn: -99,
    lastTechniqueConcept: null, pendingSwap: null, perkApAdd: 0, quickenedSpent: {}, teleology: { heading: null, phiDebt: 0, servings: {} }, titles: [], walkedThisTurn: 0, waterContact: null, waterDepth: "dry", waterSafeAt: null });
  // The one body. A seat says what is its own: id, name, life, pockets, role, and `with` for fields only that caller sets.
  // A caller that has always started from the player's fresh body passes `from`; anybody else starts from nothing.
  function body(s, H, seat, at, { target, side, arrivesRound }) {
    const ch = H.C.characters[seat.who], later = arrivesRound != null, soul = s.rules.soul?.max ?? null;
    return Object.assign(seat.from ? H.freshBody(seat.from, s) : blank(), {
      id: seat.id, character: seat.who, name: seat.name || ch.name, category: seat.category || "civilian", side, sprite: ch.sprite,
      ai: seat.who, controller: "ai", posture: "aggressive", permanentAlly: false, selectedConfig: null,
      x: at[0], y: at[1], maxLF: seat.life, lf: seat.life, pf: s.rules.maxPF, maxPF: s.rules.maxPF, ultimateCharge: 0,
      primary: ch.primary, secondary: ch.secondary, reserve: [], reserveSlots: 0, lens: copy(ch.lens || {}), level: 1, xp: 0, proficiency: 1,
      traits: [...(ch.traits || [])], passives: {}, abilities: [], aiAbilities: null, learned: [], inventory: [], inventoryCapacity: seat.pockets ?? 2,
      reaction: 0, ownerTurns: 0, boss: null, size: null, massive: false, tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0,
      moved: false, acted: false, guardUsedThisTurn: false, defeated: later, notArrived: later, arrivesRound: arrivesRound ?? null,
      eventActor: !!seat.role, eventRole: seat.role || null, aggressive: true, persuaded: false, standDownUntil: null, willpower: 10, maxWillpower: 10,
      hunting: target, forceTarget: target, forceTargetUntil: 999,
      vows: [], rite: null, riteAugment: null, inspiration: 0, role: null, audition: null, typecast: null, bond: null, soul, maxSoul: soul, husk: false,
      status: Object.fromEntries(NO_STATUS.map((k) => [k, null])),
    }, later ? { arrivesFor: target } : {}, seat.with || {});
  }

  // call: { branch, reason, target, seats, side, near, arrivesRound, by, surround }. target: the id they are after. near: the unit
  // or tile the first seat is closest to. arrivesRound: null walks in now, a round number waits for it. by: who called.
  function send(s, H, { branch, reason, target, seats, side = "civilian", near, arrivesRound = null, by = null, surround = false }) {
    const wanted = seats.filter((q) => H.C.characters[q.who] && !s.actors[q.id]);
    const spots = places(s, H, Array.isArray(near) ? near : [near.x, near.y], wanted.length, surround), sent = [];
    spots.forEach((at, i) => {
      const a = body(s, H, wanted[i], at, { target, side, arrivesRound }), id = a.id;
      s.actors[id] = a;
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
  return { BRANCHES, idsOf, lawIds, openEdge, send };
});
