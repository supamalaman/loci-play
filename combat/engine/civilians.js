"use strict";
// Civilians (Mala, 2026-10-12; docs/civilians.md): shoppers who want to be left alone, the officers who answer a call,
// and the thief who draws one. A part of the Concept Combat engine, moved verbatim out of engine.js on 2026-11-25 to give
// the core room under its 132000-character cap (claude-engine-room-spec ER1, R-20261125-09). Installed right after charge;
// every other part reads H.Civilian at call time, and the core's placeCivilian calls H.Civilian.present.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).civilians = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const { C, log, actorAt, tileAt, pickupRules } = H;
  const Roster = typeof module === "object" && module.exports ? require("../law/roster.js") : globalThis.ConceptCombatRoster;
  // ── Civilians (Mala, 2026-10-12; docs/civilians.md): shoppers who want to be left alone. They never start a
  // fight; a hit makes them hostile to that side only, and until then their attacks do nothing. Never hold the battle open.
  // Two questions (claude-law-institution-spec LI2): is this police, by the roster; and are they on duty, which is what keeps an officer to the wanted.
  const isCop = Roster.isPolice, onDuty = Roster.onDuty;
  const isThief = (u) => !!u && (u.character === "thief" || (u.primary === "stealth" && u.secondary === "deception"));
  const CHOICES = new Set(["ability", "strike", "gunShot", "grapple", "shove", "throw", "pressSubmission", "playCard", "useItem", "revealIntent", "resolveSummonUltimate"]);
  const LETS = new Set(["pickpocket"]);
  const HANDS = new Set(["strike", "grapple", "shove", "pressSubmission"]);
  let trying = false;   // the copy's own choices are not judged again
  // The state after this choice with nobody answering it, or null when the choice is refused.
  function played(s, act) {
    trying = true;
    try {
      let r = H.apply(s, act, { preview: true });
      for (let i = 0; r.ok && r.state?.phase === "response" && i < 12; i++) r = H.apply(r.state, { type: "respond", actor: H.decider(r.state).actor, response: "none" }, { preview: true });
      return r.ok && r.state ? r.state : null;
    } finally { trying = false; }
  }
  // Hurt, robbed, drained, slowed, or left holding a condition they did not have. Being moved a tile is not harm.
  function worse(u, v) {
    if (!v) return true;
    if (v.defeated || v.lf < u.lf || v.pf < u.pf || v.soul < u.soul || (v.tempoDebt || 0) > (u.tempoDebt || 0) || (v.inventory?.length || 0) < (u.inventory?.length || 0) || v.lastDamageType !== u.lastDamageType) return true;
    return Object.keys(v.status || {}).some((k) => v.status[k] && !u.status?.[k]);
  }
  // The nine tiles around somebody: Earthen Room hurts whoever stands on its ring and walls in the foe at its middle, who takes nothing.
  const ground = (s, u) => JSON.stringify([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [H.tileAt(s, u.x + dx, u.y + dy), H.heightAt(s, u.x + dx, u.y + dy), !!H.barrierAt(s, u.x + dx, u.y + dy)])));
  const Civilian = {
    side: "civilian", name: "Civilians",
    is: (u) => !!u && u.side === "civilian",
    hostileTo: (s, side) => !!s.civilians?.hostileTo.includes(side),
    sideName: (side) => (side === "player" ? "the player's side" : side === "enemy" ? "the opposing side" : `the ${side} side`),
    // A warrant is between the FBI and one person (LI4): hitting an agent angers the agents and nobody else, and they carry no grudge of the crowd's.
    angry(s, u, side) { return Roster.onWarrant(u) ? !!s.law?.warrant?.hostileTo?.includes(side) : this.hostileTo(s, side); },
    atWar(s, a, t) {
      if (!a || !t) return true;
      if (onDuty(a)) return t.side !== "civilian" && t.side !== a.side && (this.angry(s, a, t.side) || (isThief(t) && !Roster.onWarrant(a)) || t.id === a.hunting);
      if (onDuty(t) && ((isThief(a) && !Roster.onWarrant(t)) || t.hunting === a.id)) return true;   // the quarry fights back
      if (a.side === "civilian") return t.side !== "civilian" && this.hostileTo(s, t.side);
      if (t.side === "civilian" || onDuty(t)) return this.angry(s, t, a.side);
      return true;
    },
    blocked(s, src, tgt) {
      if (src && tgt && onDuty(src) && ((isThief(tgt) && !Roster.onWarrant(src)) || tgt.id === src.hunting)) return false;
      return !!src && !!tgt && (src.side === "civilian" || onDuty(src)) && tgt.side !== "civilian" && tgt.side !== src.side && src.id !== tgt.id && !this.angry(s, src, tgt.side);
    },
    attacked(s, src, tgt) {
      if (!src || !tgt || src.id === tgt.id || !s.actors[src.id] || src.side === tgt.side || src.side === "civilian" || (tgt.side !== "civilian" && !onDuty(tgt)) || s.preview || src.mirrorOf || tgt.mirrorOf || H.astralRegionOf?.(s, tgt.x, tgt.y) !== "land") return;   // mirrors and pockets (astral, deep): no civilian law there (Mala, 2026-10-26; Sunken BD1, hand-merged into ER1's part at the 1.3.578 stage)
      if (Roster.onWarrant(tgt)) {
        const against = (((s.law ||= {}).warrant ||= {}).hostileTo ||= []);
        if (!against.includes(src.side)) { against.push(src.side); log(s, { kind: "faction", actor: tgt.id, target: src.id, text: `${src.name} attacks ${tgt.name}: the FBI is now hostile to ${this.sideName(src.side)}.` }); }
        return;   // and nobody else is called over it
      }
      const book = (s.civilians ||= { hostileTo: [], members: [] });
      if (tgt.side === "civilian" && !book.members.includes(tgt.id)) book.members.push(tgt.id);
      if (!book.hostileTo.includes(src.side)) {
        book.hostileTo.push(src.side);
        log(s, { kind: "faction", actor: tgt.id, target: src.id, text: `${src.name} attacks ${tgt.name}: the ${tgt.side === "civilian" ? "civilians" : "police"} are now hostile to ${this.sideName(src.side)}.`, why: [`${tgt.side === "civilian" ? "Civilians shove" : "Officers on duty hit"} back only at a side that has hit one of them, and they still do not hold the battle open.`] });
      }
      Civilian.respond(s, src, tgt);
    },
    // PB0 (R-20261228-55): would this choice hurt a calm civilian and nobody the chooser fights? The computer never makes it (engine/kaipo.js
    // spared); a person playing may. Many moves hit people their own target tiles don't name (a charge's path, Blow Off, Kitchen Sink), so the move
    // is played on a copy and whoever is worse off afterwards was hit. A move that reaches someone the chooser
    // fights stays, ward or no ward; being aimed at them is not enough, since a charge stops at the first body.
    // Pickpocket alone is let through: a thief who robs a shopper is what brings the police.
    harms(s, act) {
      const a = s.actors[act?.actor]; if (!a || trying || !CHOICES.has(act.type) || LETS.has(act.ability)) return false;
      const here = (u) => u !== a && !u.defeated && !u.notArrived, calm = Object.values(s.actors).filter((u) => here(u) && u.side === "civilian" && !this.atWar(s, a, u));
      if (!calm.length) return false;
      const foes = Object.values(s.actors).filter((u) => here(u) && u.side !== a.side && u.side !== "bystander" && !calm.includes(u) && !H.Tourist?.is(u) && !H.Pip?.is(u) && this.atWar(s, a, u));
      const at = Array.isArray(act.target) ? act.target : null, on = (u) => act.target === u.id || (!!at && H.coversTile(u, at[0], at[1]));
      if (HANDS.has(act.type) && foes.some(on)) return false;   // a blow by hand lands on whoever it is aimed at
      const after = played(s, act); if (!after) return calm.some(on);   // it can't be tried (engine/cards.js asks about a card by its tile alone): judged by where it is aimed
      if (!calm.some((u) => after.actors[u.id] && worse(u, after.actors[u.id]))) return false;   // somebody missing from the copy is out of the scene (the Chef's table), not hurt
      if ((s.wild || []).some((w) => { const v = (after.wild || []).find((x) => x.id === w.id); return !v || v.lf < w.lf; })) return false;
      const met = new Set(after.log.slice(s.log.length).filter((e) => e.kind === "damage" || e.kind === "negate" || e.kind === "tandemAnswer" || e.spiritual).map((e) => e.target));   // the log names everybody a blow reached, even when a ward, a membrane or the Answer took all of it
      return !foes.some((u) => met.has(u.id) || worse(u, after.actors[u.id]) || (on(u) && ground(s, u) !== ground(after, u)));
    },
    // The muscle: a standing officer without a case takes it; otherwise one backup roll per round.
    respond(s, src, tgt) {
      const free = Object.values(s.actors).find((u) => !u.defeated && !u.notArrived && onDuty(u) && !Roster.onWarrant(u) && !u.hunting);
      const reason = isCop(tgt) ? "officerHarmed" : "harm", didHarm = isCop(tgt) ? "attacked an officer" : "harmed a civilian";   // officers wear civilian colors; the charge names the victim truly
      if (free) {
        free.hunting = src.id; free.forceTarget = src.id; free.forceTargetUntil = 999;
        log(s, { kind: "faction", actor: free.id, target: src.id, text: `${free.name} takes the case: ${src.name} ${didHarm}.`, why: ["The officer stays hostile until the offender is subdued."] });
        return;
      }
      if (tgt.side === "police") {   // the Heist's officers are already the police response: nobody else is called, and the one who was hit goes after them. The crew are what they came for.
        if (src.side !== s.actors[tgt.hunting]?.side) {
          Object.assign(tgt, { hunting: src.id, forceTarget: src.id, forceTargetUntil: 999 });
          log(s, { kind: "faction", actor: tgt.id, target: src.id, text: `${tgt.name} takes the case: ${src.name} ${didHarm}.`, why: ["The officer stays hostile until the offender is subdued."] });
        }
        return;
      }
      if (s.copRolledRound === s.round) return;   // one backup roll per round; failed rolls burn no badge numbers (Wetland 4099738187 went Officer 3 → Officer 6)
      s.copRolledRound = s.round;
      if (H.seededChance(`${s.seed}:coprespond:${s.round}`) >= 0.5) return;   // keyed by the round: by badge number, one failed roll repeated itself for the rest of the battle (loop 1a2a72bbb29)
      s.copN = (s.copN || 0) + 1;
      const danger = H.dist(s, src.x, src.y, tgt.x, tgt.y) <= Roster.RULES.dangerTiles;   // the one who did it still stands near them: somebody to hold the line comes first
      const [who] = Roster.responders(reason, { danger, seats: 1 }), id = `officer-${s.copN}`;
      const [a] = Roster.send(s, H, { branch: "police", reason, target: src.id, by: tgt.id, near: tgt, seats: [{
        who, id, name: `Officer ${s.copN}`, life: 80, pockets: pickupRules?.rules?.slots || 2,
        from: s.actors.player || Object.values(s.actors)[0] }] });
      if (!a) { log(s, { kind: "faction", text: "The call goes out, but no unit can reach the scene." }); return; }
      log(s, { kind: "faction", actor: id, target: src.id, tiles: [[a.x, a.y]], text: Roster.cameFor(s, H, [a.id], src.id, reason), why: ["The officer stays hostile until the offender is subdued."] });
    },
    // Places the first member, a customer with the grocery-bag sprite. Not a concept class.
    present(s, spec = {}) {
      const id = spec.id || "customer";
      if (s.actors[id]) return s.actors[id];
      const open = (x, y) => x >= 0 && y >= 0 && x < s.arena.w && y < s.arena.h && !tileAt(s, x, y).blocksMove && !actorAt(s, x, y);
      let spot = spec.at || null;
      if (!spot) {
        const px = s.actors.player?.x ?? 1, py = s.actors.player?.y ?? 3, found = [];
        for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) if (open(x, y) && Math.abs(x - px) + Math.abs(y - py) >= 2) found.push([x, y]);
        found.sort((a, b) => (Math.abs(a[0] - px) + Math.abs(a[1] - py)) - (Math.abs(b[0] - px) + Math.abs(b[1] - py)) || a[0] - b[0] || a[1] - b[1]);
        spot = found[0] || null;
      }
      if (spec.at && !open(spot[0], spot[1])) {   // their tile was taken since it was picked (a house, in Hostage Hall): the nearest open dry one within 3
        const [ax, ay] = spot, d = ([x, y]) => Math.abs(x - ax) + Math.abs(y - ay), near = [];
        for (let y = ay - 3; y <= ay + 3; y++) for (let x = ax - 3; x <= ax + 3; x++) if (d([x, y]) <= 3 && open(x, y) && !tileAt(s, x, y).tags?.includes("water")) near.push([x, y]);
        spot = near.sort((p, q) => d(p) - d(q) || p[1] - q[1] || p[0] - q[0])[0] || null;
      }
      if (!spot || !open(spot[0], spot[1])) return null;
      const base = s.actors.player || Object.values(s.actors)[0];
      const a = H.freshBody(base, s);
      const name = spec.name || "Customer";
      Object.assign(a, {
        id, character: "customer", name, category: "civilian", side: "civilian", sprite: spec.sprite || "customer",
        ai: null, controller: "ai", posture: "protective", permanentAlly: false, selectedConfig: null,
        x: spot[0], y: spot[1], maxLF: 40, lf: 40, pf: s.rules.maxPF, maxPF: s.rules.maxPF, ultimateCharge: 0,
        primary: null, secondary: null, reserve: [], reserveSlots: 0, lens: {}, level: 1, xp: 0, proficiency: 1,
        traits: ["pacifist"], passives: {}, abilities: [], aiAbilities: [], learned: [],
        inventory: [], inventoryCapacity: 0, reaction: 0, ownerTurns: 0, boss: null, size: null, massive: false,
        tempo: 0, tempoCapacity: 0, bankedTempo: 0, tempoDebt: 0, tempoSpent: 0, actionsThisTurn: 0,
        moved: false, acted: false, guardUsedThisTurn: false, defeated: false, notArrived: false, arrivesRound: null,
        eventActor: false, eventRole: null, aggressive: false, persuaded: false, standDownUntil: null, willpower: 10, maxWillpower: 10, soul: H.soulMaxFor(s.rules, null, "customer", ["pacifist"]), maxSoul: H.soulMaxFor(s.rules, null, "customer", ["pacifist"]), soulKind: null, husk: false,
      });
      a.status = { guard: null, ward: null, parry: null, membrane: null, anchor: null, stun: null, entangled: null, immovable: null, exposed: null, attention: null, rangeBuff: null, tippingPoint: null, ambush: null, catharsis: null, drowning: null };
      s.actors[id] = a;
      if (!s.order.includes(id)) s.order.push(id);
      s.disclosures[id] = {}; s.knowledge[id] = {}; s.observedAbilities[id] = [];
      for (const other of Object.keys(s.actors)) {
        (s.knowledge[other] ||= {})[id] ||= { secondary: true, lens: true, abilities: {} };
        if (other !== id) s.knowledge[id][other] = { secondary: true, lens: true, abilities: {} };
      }
      const book = (s.civilians ||= { hostileTo: [], members: [] });
      if (!book.members.includes(id)) book.members.push(id);
      log(s, { kind: "faction", actor: id, tiles: [spot], text: `${name} is here with the groceries, and wants to be left alone.`, why: ["Civilians do not start fights, and they do not have to fall for the battle to end."] });
      return a;
    },
  };
  const policeRound = (s) => { Roster.takeRound(s, H); H.Dispatch?.pursuitRound(s, H); H.Dispatch?.warrantRound(s, H); };   // the Heist's police, the pursuit's next squad, and the FBI
  return { Civilian, isCop, onDuty, canArrest: Roster.canArrest, policeRound, isThief };
});
