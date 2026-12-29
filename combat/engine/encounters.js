"use strict";
// The random encounter selector and the shared schedule placement used by Warfare.
// Install after fast-clone and factions. The core binds both helpers after installation.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).encounters = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  const { C, key, terrainData, mapgen, vegetation, modeRules, bossRules, RandomEvents, Visitors, clone } = H;
  const HSQD = typeof module === "object" && module.exports ? require("../modes/hit-squad-data.js") : (typeof self !== "undefined" ? self : this).ConceptCombatHitSquad || null;   // HS4: the live roster (the factions pattern below)
  const HSBD = typeof module === "object" && module.exports ? require("../bosses/boss-data.js") : (typeof self !== "undefined" ? self : this).ConceptCombatBossData || null;   // HS4: the Tallyman's boss stats, wired or not
  // The picker and duel must agree even when an NPC has several kits and its secondary can change.
  function actorKit(a, ch, opts) {
    let selectedConfig = null;
    // Reinforcements skip random configuration rolls, but still need their default playable kit.
    if (!ch.primary && ch.configs?.length) { selectedConfig = ch.configs[0]; ch = { ...ch, ...clone(selectedConfig) }; }

    if (opts.randomizeNPCs && a.id !== "player" && !a.eventActor && ch.side !== "player" && ch.configs?.length) {
      let h = 2166136261;
      for (const char of `${opts.seed ?? 0}:${a.id}`) h = Math.imul(h ^ char.charCodeAt(0), 16777619) >>> 0;
      selectedConfig = ch.configs[h % ch.configs.length];
      ch = { ...ch, ...selectedConfig, name: ch.name, sprite: ch.sprite, ai: ch.ai, side: a.side || ch.side };
    }
    if (a.eventLoadout) ch = { ...ch, ...a.eventLoadout, name: a.name || ch.name, sprite: a.sprite || ch.sprite, side: a.side || ch.side };
    return { ch, selectedConfig };
  }
  function settledPair(seed, slot, character) {
    const a = { ...slot, character };
    const { ch } = actorKit(a, C.characters[character], { seed, randomizeNPCs: true });
    const held = { primary: ch.primary, secondary: ch.secondary };
    // Settle the real wheelhouse roll into a disposable pair. It uses only rules, seed and this slot.
    H.wheelhouseSettle?.({ rules: C.rules, seed, actors: { [a.id]: held } }, a, ch);
    return held;
  }
  // R4: arrivals are on the field before the round's Spirit roles are cached. Ask who led the existing crew.
  function reinforcementCall(s, event) {
    const hero = s.actors.player;
    if (!event.respectWeighted || event.forced || event.tofuPack || !event.characters?.length || !(hero?.passives?.bossRespect > 0)
        || hero.side !== "player" || hero.defeated || hero.notArrived || !(hero.lf > 0)) return null;
    const wave = new Set(event.actorIds || []);
    if (![...wave].some((id) => {
      const u = s.actors[id];
      return u?.side === "enemy" && !u.defeated && !u.notArrived && u.lf > 0;
    })) return null;
    const Spirit = typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit;
    const prior = { ...s, actors: Object.fromEntries(Object.entries(s.actors).filter(([id]) => !wave.has(id))) };
    const roles = Spirit?.assignRoles(prior, "enemy", H);
    const leader = roles && Object.values(prior.actors).find((u) => roles[u.id] === "leader");
    if (!leader || !(leader.lf > 0) || Spirit.recognizedMain(prior, leader, H) !== hero) return null;
    return `${leader.name} calls for reinforcements against ${hero.name}.`;
  }
  function randomEncounterOptions(seed, playerLoadout = {}, terrainChoice = "random", eventContext = {}) {
    // R3 and R4 cannot buy or lose a Hit Squad fight by changing the round-one ally.
    // Only a possible meeting needs the old draw. Its team, if any, keeps that whole setup.
    const teamRoll = HSQD?.ROSTER && eventContext.allowTeamMeeting !== false && typeof eventContext.accountLevel === "number"
      && eventContext.accountLevel >= 30 && ((seed ^ 0x85ebca6b) >>> 0) % 25 === 0;
    const rank = eventContext.allowRespectCounters === true ? eventContext.respectLevel || 0 : 0;
    if (teamRoll && rank > 0) {
      const plain = rollEncounter(seed, playerLoadout, terrainChoice, eventContext, 0, true);
      if (plain.theme?.id === "scenario-hitSquadTeam") return plain;
    }
    return rollEncounter(seed, playerLoadout, terrainChoice, eventContext, rank, teamRoll && !(rank > 0));
  }
  function rollEncounter(seed, playerLoadout, terrainChoice, eventContext, rank, teamRoll) {
    let state = (seed >>> 0) || 0x6d2b79f5;
    const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
    const roster = Object.entries(C.characters).filter(([id, ch]) => id !== "warden" && id !== "police_officer" && id !== eventContext.mainCharacter && !ch.permanentAlly && !ch.randomEventOnly && !ch.playerOnly && Array.isArray(ch.configs)).map(([id]) => id);   // police never spawn in randomized raids: they respond to harm done
    for (let i = roster.length - 1; i > 0; i--) { const j = next() % (i + 1); [roster[i], roster[j]] = [roster[j], roster[i]]; } H.Factions?.feudSafe(C.rules, roster);   // feuding crews never share the enemy side (docs/ramayana-faction.md §2a)
    // Mala, 2026-10-09: scenario rolls use a separate stream to keep plain seeded encounters identical.
    const everything = !!eventContext.everything;
    let st2 = ((seed ^ 0x51ed2701) >>> 0) || 1;
    const roll = (n) => { st2 = (Math.imul(st2, 1664525) + 1013904223) >>> 0; return (st2 >>> 8) % n; };
    if (everything && terrainData) {
      const designed = Object.keys(terrainData.arenas || {}).filter((id) => id !== "warfareField" && !terrainData.arenas[id].interior && !terrainData.arenas[id].setPiece);   // interiors (the ship) and set pieces (Heart Court) are reached by mission, never rolled
      const pick = roll(designed.length + 3);
      terrainChoice = pick < 3 ? "random" : designed[pick - 3];   // generated maps weighted ×3
    }
    const count = everything ? 1 + roll(4) : 1 + ((Math.imul(((seed ^ 0x2c1b3c6d) >>> 0) || 1, 1664525) + 1013904223) >>> 8) % 3;   // own hash: some roster sizes rolled one count for every seed (2026-10-24)
    const maxLF = count === 1 ? 100 : count === 2 ? 55 : count === 3 ? 38 : 30;
    const spots = count === 1 ? [[7, 2]] : count === 2 ? [[7, 1], [7, 3]] : count === 3 ? [[7, 0], [7, 2], [7, 4]] : [[7, 0], [7, 2], [7, 4], [6, 1]];
    const participants = [{ id: "player", character: "warden", side: "player", at: [1, 2] }];
    for (let i = 0; i < count; i++) participants.push(count === 1 && i === 0 && ((seed ^ 0x7a11e9) >>> 0) % 6 === 0 && bossRules?.data?.bosses?.tallyman ? { id: "random-foe-1", character: "boss-tallyman", boss: "tallyman", side: "enemy", at: spots[0], size: { ...bossRules.data.bosses.tallyman.size }, maxLF: bossRules.data.bosses.tallyman.lf, startingLF: bossRules.data.bosses.tallyman.lf } : { id: `random-foe-${i + 1}`, character: roster[i], side: "enemy", at: spots[i], maxLF });   // the Tallyman walks the roads (Mala, 2026-10-19): rare 1v1, independent hash, no stream moves
    if (count === 1) H.cartoonFoe(seed, participants[1]);   // snail K1 (factions.js)
    if (count === 1 && !(eventContext.accountLevel < 15)) H.hitSquadFoe(seed, participants[1]);   // hit squad waits for level 15 (loop 1a297793175): an unknown level keeps the old roll, and the gate draws nothing so no seed stream moves
    const fits = (id, side) => !H.Factions || H.Factions.fits(C.rules, id, side);
    if (rank > 0) RandomEvents?.applyRespectCounters(C, seed, participants, roster, eventContext.mainCharacter,
      playerLoadout, rank, (id, slot) => settledPair(seed >>> 0, slot, id), fits);
    const reserved = rank > 0 ? new Set(participants.map((p) => p.character)) : null;
    let arenaData = null;
    if (mapgen && terrainData) {
      if (terrainChoice === "random" || terrainChoice === "generated" || !terrainChoice) arenaData = mapgen.generate({ seed: (seed + 0x9e3779b9) >>> 0 });
      else if (terrainData.arenas[terrainChoice]) arenaData = mapgen.designed(terrainChoice);
      if (arenaData && vegetation) arenaData = vegetation.populate(arenaData, { seed: (seed ^ 0xa5a5a5a5) >>> 0 });
      const ps = arenaData?.spawns?.player || [], es = arenaData?.spawns?.enemy || [];
      if (ps.length) participants[0].at = ps[0];
      participants.slice(1).forEach((p, i) => { if (es[i]) p.at = es[i]; });
    }
    const allyNote = {};
    const scenario = everything ? {
      // Escape and Assassinate are archived (modes.js); the six-way roll is kept so seeds still spread the same way.
      objective: ["classic", "classic", "survive", "totalVictory", "escape", "assassinate"].map((id) => modeRules?.modes?.[id]?.archived ? "classic" : id)[roll(6)],
      ally: H.Factions.startingAlly(eventContext, roster.slice(count), participants, roll, allyNote, reserved),
      theyOpen: roll(100) < 35,
      terrain: terrainChoice === "random" ? `${String(arenaData?.name || arenaData?.archetype || "Open").split(" · ")[0]} (generated)` : (terrainData?.arenas?.[terrainChoice]?.name || terrainChoice),
    } : null;
    if (scenario?.ally) {   // a companion from the start, beside the player
      const [px, py] = participants[0].at, ps = arenaData?.spawns?.player || [];
      // No second player spawn: stand beside the player, on the map (below first, as before; an arena whose player
      // spawn is on its last row used to put the ally one row off the bottom).
      const rows = arenaData?.map, onMap = ([x, y]) => !rows || (y >= 0 && y < rows.length && x >= 0 && x < rows[y].length && !C.tiles[rows[y][x]]?.blocksMove && !participants.some((q) => q.at && q.at[0] === x && q.at[1] === y));
      const beside = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => [px + dx, py + dy]).find(onMap) || [px, Math.max(0, py - 1)];
      participants.push({ id: "random-ally-1", character: scenario.ally, side: "player", at: ps[1] || beside });
    }
    const met = RandomEvents?.knownAllies(C, eventContext, participants);   // S3c: people you fought beside or talked down
    const reinforcements = roster.filter((id) => !participants.slice(1).some((p) => p.character === id) && (!H.Factions || H.Factions.fits(C.rules, id, participants.filter((p) => p.side === "enemy").map((p) => p.character))));   // feud: never beside a feuding crew
    const [favored, foeFavored] = RandomEvents?.favorsBySide?.(C, eventContext.mainCharacter, participants) || [[], []], eventSchedule = RandomEvents?.create(seed, { allies: [...met.allies, ...favored].filter((id) => !H.Factions || H.Factions.fits(C.rules, id, [eventContext.mainCharacter, ...participants.filter((p) => p.side === "player").map((p) => p.character)])), favored, known: met.known, foeFavored, opponents: participants.slice(1).map(p => p.character), fits, roster: reinforcements,
      respectLevel: rank, occupied: rank > 0 ? [eventContext.mainCharacter, ...participants.map((p) => p.character)] : [], archivistStart: eventContext.mainCharacter === "archivist" || participants.some(p => p.character === "archivist" && p.side === "player") })?.filter(e=>e.type!=="ally"||e.character!==eventContext.mainCharacter) || [];   // The Errand (random-events.js)
    participants.push(...eventParticipantsFor(eventSchedule, participants, arenaData));
    const startPhase = roll(100) < 50 ? "night" : "day";   // rules.time: a random encounter rolls where the clock starts
    const out = { encounter: "randomEncounter", startPhase, ...(C.characters[eventContext.mainCharacter] ? {mainCharacter:eventContext.mainCharacter} : {}), seed: seed >>> 0, randomizeNPCs: true, randomEventSchedule: eventSchedule,
      startingActor: "player", participants, arenaData, allyNote: allyNote.text || null, loadouts: { player: clone(playerLoadout) } };
    if (scenario) {
      const objName = { classic: "Classic", survive: "Survive", totalVictory: "Total victory", escape: "Escape", assassinate: "Assassinate" }[scenario.objective];
      Object.assign(out, { mode: scenario.objective, rollWeather: true, scenario,
        startingActor: scenario.theyOpen ? participants[1].id : "player",
        title: `Random scenario: ${objName} · ${scenario.terrain} · ${count} opponent${count === 1 ? "" : "s"}${scenario.ally ? ` · with ${C.characters[scenario.ally]?.name || scenario.ally}` : ""}${scenario.theyOpen ? " · they move first" : ""}` });
    }
    // Hit squad HS4: the rare random team fight. R-20261220-33: with company aboard at level 30+,
    // one roll in twenty-five fields the squad instead of the rolled foes — team
    // size follows her side capped at five, on its own hash so no stream moves.
    // The opening names the live roster version and tape (hit-squad-data.js).
    if (teamRoll) {
      const hsSide = participants.filter(HSQD.onPlayerSideAtStart).length;
      if (hsSide > 1 && !participants.some((p) => p.boss)) {
        const hsTeam = HSQD.ROSTER.members.slice(0, Math.min(HSQD.ROSTER.members.length, HSQD.squadFieldable(hsSide)));
        const hsEs = (arenaData && arenaData.spawns && arenaData.spawns.enemy) || [];
        const hsSpots = [[7, 0], [7, 2], [7, 4], [6, 1], [6, 3]];
        const hsNames = HSQD.squadNames(HSQD.ROSTER, C.characters).slice(0, hsTeam.length);
        const hsFoes = hsTeam.map((m, i) => {
          const hsAt = (hsEs[i] || hsSpots[i] || [7, 2]).slice();
          const hsBase = { id: "random-foe-" + (i + 1), character: m.character, side: "enemy", at: hsAt, maxLF: ({ 2: 55, 3: 38, 4: 30, 5: 24 })[hsTeam.length], hitSquad: m.id };
          if (m.character === "boss-tallyman" && HSBD && HSBD.bosses && HSBD.bosses.tallyman) return { ...hsBase, boss: "tallyman", size: { ...HSBD.bosses.tallyman.size }, maxLF: HSBD.bosses.tallyman.lf, startingLF: HSBD.bosses.tallyman.lf };
          return hsBase;
        });
        for (let i = participants.length - 1; i >= 1; i--) { const p = participants[i]; if (p.side === "enemy" && (/^random-foe-/.test(p.id) || p.eventRole === "reinforcement")) participants.splice(i, 1); }   // R-20261221-22: the squad replaces the rolled foes and no reinforcements join
        out.randomEventSchedule = (out.randomEventSchedule || []).filter((e) => e.type !== "reinforcements");   // their arrival log lines go with them; allies, weather and the rest stand
        participants.splice(1, 0, ...hsFoes);
        out.title = `The Team Fight · ${hsTeam.length} opponent${hsTeam.length === 1 ? "" : "s"}`;   // R-20261221-22: the title shows the squad's count, not the roll's
        out.theme = { id: "scenario-hitSquadTeam", title: "The Team Fight", text: HSQD.squadLine(HSQD.ROSTER, hsNames) };   // HS4: the opening is the only new string
      }
    }
    seatHunt(out, seed, arenaData);
    return out;
  }
  // Half-breed HL2 (claude-half-breed-lineage-spec section 2): a half-breed on either side from the start brings Greedigut one time in four. His own seed hash, asked last, so no other roll moves.
  function seatHunt(out, seed, arenaData) {
    const R = C.rules.tenancy?.greedigut?.hunt, who = (p) => (p.id === "player" && C.characters[out.mainCharacter] ? out.mainCharacter : p.character);
    const born = (p) => !p.eventActor && [...(C.characters[who(p)]?.traits || []), ...(p.traits || [])].some((t) => (t?.id || t) === "interdimensionalLineage");
    if (!R || !RandomEvents || !out.participants.some(born) || RandomEvents.hash(seed, "greedigut:hunt") >= R.chance) return;
    const [event] = RandomEvents.create(seed, { force: { hunt: { type: "greedigut", hunt: true, rolled: true } }, checkpoints: [{ id: "hunt", round: R.round, label: `Round ${R.round}` }] });
    out.participants.push(...eventParticipantsFor([event], out.participants, arenaData));
    const later = out.randomEventSchedule.findIndex((e) => e.round > event.round);
    out.randomEventSchedule.splice(later < 0 ? out.randomEventSchedule.length : later, 0, event);
  }
  // The units a schedule's events will bring, each given an edge tile now and a round to arrive in. Fills each
  // event's actorIds. Used by random encounters and by Warfare.
  function eventParticipantsFor(eventSchedule, participants, arenaData) {
    const occupied = new Set(participants.map(p => key(...p.at)));
    const edgeSpawn = () => {
      const map = arenaData?.map || C.arenas.gapCourt.map, H = map.length, W = map[0].length;
      const candidates = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!(x === 0 || y === 0 || x === W - 1 || y === H - 1) || occupied.has(key(x, y))) continue;
        const ch = map[y][x], tile = terrainData?.terrain?.[ch];
        if (ch === "#" || ch === "~" || tile?.blocksMove || (arenaData?.objects || []).some(o => o.x === x && o.y === y && o.blocksMove)) continue;
        candidates.push([x, y]);
      }
      candidates.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      const at = candidates[0] || [Math.min(1, W - 1), Math.min(1, H - 1)]; occupied.add(key(...at)); return at;
    };
    const eventParticipants = [];
    for (const event of eventSchedule) {
      let specs = [];
      if (event.type === "ally") specs = [{ character: event.character, side: "player", role: "ally" }];
      if (event.type === "visitors" && Visitors) specs = Visitors.specs(event);
      if (event.specs) specs = event.specs;
      if (event.type === "reinforcements") specs = event.characters.map(character => ({ character, side: "enemy", role: "reinforcement" }));
      if (event.type === "supervillain") specs = [
        { character: "super_villain", displayName: "Super Villain", sprite: "super-villain", loadout: { primary: "deception", secondary: "pathway" }, traits: ["genius"], side: "villain", role: "supervillain", arrivesRound: event.round },   // shared villain faction (was a singleton side per event)
        ...event.heroes.map((hero, i) => ({ character: hero === "superHeroine" ? "super_heroine" : "super_hero", displayName: hero === "superHeroine" ? "Super Heroine" : "Super Hero", sprite: hero === "superHeroine" ? "super-heroine" : "super-hero", loadout: hero === "superHeroine" ? { primary: "elasticity", secondary: "resonance" } : { primary: "barrier", secondary: "adaptation" }, side: "hero", role: "superhero", arrivesRound: event.heroRound })),   // shared hero faction (hero + heroine are allies now)
      ];
      event.actorIds = specs.map((spec, i) => {
        const id = `event-${spec.role}-${event.id}-${i + 1}`;
        eventParticipants.push({ id, character: spec.character, name: spec.displayName, sprite: spec.sprite, eventLoadout: spec.loadout, traits: spec.traits,
          side: spec.side, at: edgeSpawn(), arrivesRound: spec.arrivesRound || event.round, eventActor: true, eventRole: spec.role,
          ...(spec.role === "superhero" ? { arrivesFor: `event-supervillain-${event.id}-1` } : {}),   // heroes come for the villain; a beaten villain means they never arrive
          ...(event.aggressive && spec.role === "reinforcement" ? { aggressive: true } : {}) });
        return id;
      });
    }
    return eventParticipants;
  }

  return { randomEncounterOptions, eventParticipantsFor, actorKit, reinforcementCall };
});
