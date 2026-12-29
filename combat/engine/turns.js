"use strict";
// Turn structure: rounds, turn start and end, upkeep.
// A part of the Concept Combat engine, split out of engine.js on 2026-10-11 (tools/split-engine.mjs). It is not a
// module in its own right: engine.js installs it with the host object H (everything the engine closure has in
// scope) and it hands back the functions it defines. Function bodies are exactly as they were in engine.js.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).turns = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const Spirit = () => (typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit) || null;
    const Orders = () => (typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders) || null;
    const OG = () => (typeof module === "object" && module.exports ? (() => { try { return require("../orgonite/orgonite.js"); } catch { return null; } })() : globalThis.ConceptCombatOrgonite) || null;
    const Banquet = () => (typeof module === "object" && module.exports ? require("../banquet/banquet.js") : globalThis.ConceptCombatBanquet) || null;   // the Chef's banquet room (a kind of s.film)
    const Propagule = () => (typeof module === "object" && module.exports ? (() => { try { return require("../terrain/propagule.js"); } catch { return null; } })() : globalThis.ConceptCombatPropagule) || null;   // Vivipary (VV1)
    const CardGame = () => (typeof module === "object" && module.exports ? require("../cardgame/cardgame.js") : globalThis.ConceptCombatCardGame) || null;   // Card Game room (CG1)
    const { Auras, C, EmergentIdeas, EnemySummons, ClassRuntime, Climate, Director, EM, MaidSystems, Performers, SHADE, Stealth, Vows, actorAt, addStun, auraH, beastTick, callCompanion, companionTick, cornerAdvice, bossRules, classH, conceptName,
      currentId, dist, dreamSpaceRules, edgeUsed, hasSight, heightAt, insightRules, isMonster, key, log, monsterApply, monsterCtx, poisonTick, coilTick,
      presidentContext, presidentRules, presidentUnits, processRandomEvents, progress, refreshDrowning, ritualTick, riteTick, runWildEnvironment, settleHomeward,
      summonRules, syncPresidentUnit, updateWildTelegraphs } = H;
    // defined by parts installed after this one: reached through H when called
    const advance = (...args) => H.advance(...args);
    const applyFall = (...args) => H.applyFall(...args);
    const applyTrueFormReveal = (...args) => H.applyTrueFormReveal(...args);
    const checkDreamCollapse = (...args) => H.checkDreamCollapse(...args);
    const checkOutcome = (...args) => H.checkOutcome(...args);
    const closeDreamSummons = (...args) => H.closeDreamSummons(...args);
    const closeDreamTreeants = (...args) => H.closeDreamTreeants(...args);
    const findOpp = (...args) => H.findOpp(...args);
    const visageGaze = (...args) => H.visageGaze(...args);
    const hasTrait = (...args) => H.hasTrait(...args);
    const sapAfterHeal = (s, a, u, healed) => ((typeof module === "object" && module.exports ? require("../mythic-plants/sammu.js") : globalThis.ConceptCombatSammu) || null)?.sap(s, a, u, healed, { rules: s.rules, hasTrait: H.hasTrait, log: H.log, Injury: H.Injury });   // Juvenescent Sap (SN1a): the patch owner's pulse
    const hit = (...args) => H.hit(...args);
    const tendPlants = (...args) => H.tendPlants(...args);
    const moduleArena = (...args) => H.moduleArena(...args);
    const opponentsOn = (...args) => H.opponentsOn(...args);
    const resolveDelayed = (...args) => H.resolveDelayed(...args);
    const resolveDreamRound = (...args) => H.resolveDreamRound(...args);
    const resolveRandomDreamRift = (...args) => H.resolveRandomDreamRift(...args);
    const resolveFeatherRift = (...args) => H.resolveFeatherRift(...args);
    const resolveDreamAppearances = (...args) => H.resolveDreamAppearances(...args);
    const resolveScheduled = (...args) => H.resolveScheduled(...args);
    const runTrueFormTechnique = (...args) => H.runTrueFormTechnique(...args);
    const seededChance = (...args) => H.seededChance(...args);
    const skipUnable = (...args) => H.skipUnable(...args);
    const syncTrueFormFields = (...args) => H.syncTrueFormFields(...args);
    const target = (...args) => H.target(...args);
    const traitOn = (a, id) => (a?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === id);

    // Heavy Armor: a ward replaced each round, 10 then 9, 8, 7… to 0. Hits spend it. A broken plate
    // is not refilled until the next round, and a different ward already on him is left alone.
    function plateHeavyArmor(s) {
      const n = Math.max(0, 11 - Math.max(1, s.round || 0));
      for (const a of Object.values(s.actors)) {
        if (!a || a.defeated || a.notArrived || !traitOn(a, "heavyArmor")) continue;
        if (a.heavyArmorRound === s.round) continue;
        const existing = a.status?.ward;
        if (existing && !existing.heavyArmor) continue;
        a.heavyArmorRound = s.round;
        if (n <= 0) { if (existing?.heavyArmor) a.status.ward = null; continue; }
        a.status.ward = { label: "Heavy armor", owner: a.id, protection: n, heavyArmor: true };
        log(s, { kind: "effect", actor: a.id, text: `${a.name}: heavy armor wards ${n} this round.` });
      }
    }
    // Established Guard arms at the end of a turn he spent standing still. turnStart clears `moved`
    // before any action, so the snapshot has to be the tile he actually finishes on.
    function armEstablishedGuard(s, a) {
      const passive = ClassRuntime?.builds?.[a.character]?.passives?.established_guard;
      if (!passive || a.defeated) return;
      const tile = a.guardTile;
      if (!(tile && tile[0] === a.x && tile[1] === a.y && !a.moved)) return;
      const mul = passive.effect?.nextDirectionalDefenseMul ?? 0.8;
      a.status.establishedGuard = { ready: true, mul };
      log(s, { kind: "effect", actor: a.id, text: `${a.name} holds the ground: the next shield-side hit is ×${mul}.` });
    }

    // ── turn structure (spec §7 provisional turn-start order) ─────────────────
    // ── True Super Speed SS4: Second Beat (claude-true-super-speed-spec 1.5; R-20261114-21, R-20261115-32) ──
    // A speedster acts twice a round, half a turn each. Beat 1 is the owner turn at their own slot: at its start the
    // budget is split (beatShare now, the rest held in a.secondBeat). Beat 2 is a copy of their id that placeBeats puts
    // half a round after their own slot, counted round the order (a late slot's beat 2 comes early in the round, and
    // spends what the last round's beat 1 held). Beat 2 is not an owner turn: ownerTurns does not move and no upkeep
    // runs. s.beats[id].rank says which occurrence of the id is the beat, so splices of other ids never confuse it.
    const beatShare = (s) => s.rules.trueSpeed?.beatShare || 0;
    function dropBeats(s) {
      for (const [id, b] of Object.entries(s.beats || {})) {
        const at = s.order.map((x, i) => (x === id ? i : -1)).filter((i) => i >= 0);
        if (at.length < 2) continue;
        const i = at[b.rank]; s.order.splice(i, 1); if (i < s.turnIndex) s.turnIndex -= 1;
      }
      s.beats = {};
    }
    function placeBeats(s) {
      dropBeats(s);
      if (!beatShare(s)) return;
      const live = (id, i) => s.order.indexOf(id) === i && s.actors[id] && !s.actors[id].defeated && !s.actors[id].notArrived;
      const slots = s.order.map((id, i) => (live(id, i) ? i : -1)).filter((i) => i >= 0), wait = Math.max(1, Math.floor(slots.length / 2));   // alone: beat 2 follows beat 1
      const after = {};   // order index → speedster ids whose beat 2 follows that slot
      for (const [k, i] of slots.entries()) {
        const id = s.order[i]; if (!hasTrait(s.actors[id], s.rules.trueSpeed.trait)) continue;
        const at = slots[(k + wait) % slots.length];
        (after[at] ||= []).push({ id, rank: at < i ? 0 : 1 });   // rank 0: counted round the order, beat 2 comes before the own slot
      }
      const next = [];
      for (const [i, id] of s.order.entries()) { next.push(id); for (const b of after[i] || []) { next.push(b.id); s.beats[b.id] = { rank: b.rank }; } }
      s.order = next;
    }
    function isBeat(s) {
      if (s.answerTurn?.active) return false;   // Tandem T5b: an extra turn from the Answer is a whole owner turn, never a beat
      const id = s.order[s.turnIndex], b = s.beats?.[id]; if (!b) return false;
      const at = s.order.map((x, i) => (x === id ? i : -1)).filter((i) => i >= 0);
      return at.length > 1 && at[b.rank] === s.turnIndex;
    }
    // Beat 1, after every turn-start modifier: keep beatShare of the budget, hold the rest for beat 2. Friction keeps the whole turn.
    function splitBeat(s, a) {
      a.secondBeat = null;
      if (!s.beats?.[a.id] || !H.blur?.(s, a) || a.tempo <= 0) return;
      const now = Math.floor(a.tempo * beatShare(s)), held = a.tempo - now;
      a.tempo = now; a.tempoCapacity = Math.max(1, now); a.secondBeat = { ap: held };
      log(s, { kind: "tempo", actor: a.id, text: `${a.name} runs on a faster clock: ${now} action points now, ${held} in the second beat.` });
    }
    function beatTurn(s, a) {
      // A late slot's beat 2 comes before its own slot, so it spends what the last round's beat 1 held. In round 1 there was
      // no last round: before the first owner turn the early beat gets a fresh half turn, so round 1 is worth a whole turn too.
      const opening = a && !a.defeated && !a.ownerTurns && !a.secondBeat && H.blur?.(s, a) ? Math.floor(s.rules.actionPointsPerTurn * beatShare(s)) : 0;
      const held = a?.secondBeat?.ap || opening;
      if (a) a.secondBeat = null;
      if (!held || a.defeated) { endTurn(s); return; }   // nothing held (Friction at beat 1, or under Friction at round 1's early beat): the slot passes
      H.speedSync(s, a);
      if (!H.blur(s, a)) {   // Friction at the beat: the held half is banked, not lost
        const kept = Math.max(0, Math.min(held, (s.rules.maxBankedActionPoints ?? 100) - (a.bankedTempo || 0)));
        a.bankedTempo = (a.bankedTempo || 0) + kept;
        log(s, { kind: "tempo", actor: a.id, text: `${a.name} is slowed out of the second beat; ${kept} AP held.` });
        endTurn(s); return;
      }
      s.turnDamageCounts = {};
      a.beatNo = 1; a.moved = false; a.acted = false; a.walkedThisTurn = 0; a.tempo = held; a.tempoCapacity = Math.max(1, held);
      log(s, { kind: "turn", actor: a.id, text: opening && !a.secondBeat && held === opening && !a.ownerTurns ? `${a.name} is quick off the mark: half a turn before their own.` : `${a.name} moves again: the second beat.` });
      log(s, { kind: "tempo", actor: a.id, text: `${a.name} has ${held} action points.` });
    }
    // A fallen owner takes no more turns. Count only the time left on her own
    // ropes and stones, without ticking any other status or the actor herself.
    function ageUnattendedGear(s) {
      for (const u of Object.values(s.actors)) {
        const rope = u.status?.makeFast;
        if (!rope) continue;
        const owner = s.actors[rope.owner];
        if (!owner || (owner.defeated && --rope.expiresAt <= owner.ownerTurns)) {
          delete u.status.makeFast;
          if (!u.defeated) log(s, { kind: "expire", actor: u.id, text: `${u.name}'s rope goes slack.` });
        }
      }
      if (!s.arena.objects?.some(o => o.type === "breakwaterStone")) return;
      s.arena.objects = s.arena.objects.filter(o => {
        if (o.type !== "breakwaterStone") return true;
        const owner = s.actors[o.owner];
        return owner && (!owner.defeated || --o.expiresAt >= owner.ownerTurns);
      });
    }
    // The turn order roll (R-20261222-49, -56): one roll for each fighter when the battle starts, kept all battle. 2d6, +2 for a quick
    // body (either speed trait, never both), -2 in heavy armour. One list, highest first; a tie goes to the player's side, then to a
    // seeded draw. Whoever has not arrived yet doesn't roll and waits at the end; a summon already out stands right after its summoner.
    // Only a battle whose options say rollInitiative comes here. Returns the opening log line's words.
    function rollFor(s, id) {
      const u = s.actors[id], chance = (part) => H.seededChance(`${s.turnRoll.seed}:initiative:${id}:${part}`), dice = [1, 2].map((n) => 1 + Math.floor(chance(n) * 6));
      const quick = traitOn(u, "insaneReflexes") || traitOn(u, "fleetFooted") ? 2 : 0, heavy = traitOn(u, "heavyArmor") ? 2 : 0;
      return s.turnRoll.rolls[id] = { total: dice[0] + dice[1] + quick - heavy, dice, quick, heavy, tie: chance("tie") };
    }
    const sooner = (s, a, b) => { const A = s.turnRoll.rolls[a], B = s.turnRoll.rolls[b], mine = (id) => (s.actors[id]?.side === "player" ? 1 : 0); return B.total - A.total || mine(b) - mine(a) || B.tie - A.tie; };
    function rollOrder(s, seed, lead = null) {
      const rolls = (s.turnRoll = { seed, rolls: {} }).rolls;
      const present = [], late = [], brought = [];
      for (const id of s.order) (s.actors[id].notArrived ? late : s.actors[id].summon ? brought : present).push(id);
      for (const id of present) rollFor(s, id);
      s.order = present.sort((a, b) => sooner(s, a, b));
      for (const id of brought) s.order.splice(s.order.indexOf(s.actors[id].summon.owner) + 1, 0, id);
      s.order.push(...late); s.turnRoll.order = s.order.slice();   // the order as rolled: what round 2 goes back to when one side leads round 1, and what a fight tape replays
      if (lead) { s.turnRoll.lead = lead; s.turnRoll.leading = true; const leads = (id) => s.actors[id].side === lead && !s.actors[id].notArrived; s.order = [...s.order.filter(leads), ...s.order.filter((id) => !leads(id))]; }
      const name = (id) => s.actors[id].name;
      return { text: `${s.order.map((id) => (rolls[id] ? `${name(id)} ${rolls[id].total}` : name(id))).join(" → ")} (turn order rolled${lead ? "; they move first in round 1" : ""})`,
        // Only your own side's dice are spelled out: a foe's bonus would name a trait you have not found yet.
        why: s.order.filter((id) => rolls[id] && s.actors[id].side === "player").map((id) => { const r = rolls[id]; return `${name(id)} rolled ${r.dice[0]} and ${r.dice[1]}${r.quick ? ", +2 for being quick" : ""}${r.heavy ? ", −2 for heavy armor" : ""}.`; }) };
    }
    // A fighter set down after the roll but before round 1 (a Trial's unbound tandem) rolls into its place. Returns its total, or null in a battle that did not roll.
    function rollIn(s, id) {
      if (!s.turnRoll) return null;
      const { total } = rollFor(s, id), order = s.order.filter((o) => o !== id);
      const at = order.findIndex((o) => (s.turnRoll.rolls[o] ? sooner(s, id, o) < 0 : s.actors[o]?.notArrived));
      order.splice(at < 0 ? order.length : at, 0, id); s.order = order; s.turnRoll.order = order.slice();
      return total;
    }
    // Whoever a fighter brings into a battle acts right after them, on either side (R-20261222-61, -64). Whoever comes on their own joins the end.
    function standAfter(s, id, by) {
      const now = s.order[s.turnIndex] === by ? s.turnIndex : s.order.indexOf(by);   // a second beat brings them in after that beat
      if (s.turnRoll) (s.turnRoll.by ||= {})[id] = by;
      if (now < 0) { s.order.push(id); return; }
      s.order.splice(now + 1, 0, id); if (now < s.turnIndex) s.turnIndex += 1;
    }
    const BRINGS = ["summon", "companion", "beast", "communed", "awakened", "cameo", "hired", "summonBinding"];   // where a fighter keeps the name of whoever brought them
    const broughtBy = (s, id) => { const u = s.actors[id], key = BRINGS.find((k) => u?.[k]?.owner); return s.turnRoll.by?.[id] ?? u?.soulOf ?? (key ? u[key].owner : null); };
    // "They move first" is round 1 only: from round 2 the rolled list stands, with whoever joined in round 1 placed once by the arrival rule.
    // A pocket (film, table, card duel) opened in round 1 closes in round 1, so it never brings that round's list back (R-20261223-05).
    function backToRoll(s) {
      if (!s.turnRoll?.leading || s.round < 2) return;
      delete s.turnRoll.leading;
      const here = [...new Set(s.order)],   // once each: a second beat or an extra turn from round 1 is not a second place
         order = s.turnRoll.order.filter((id) => here.includes(id)), joined = here.filter((id) => !order.includes(id));
      const brought = joined.filter((id) => here.includes(broughtBy(s, id))), alone = joined.filter((id) => !brought.includes(id));
      order.push(...alone);
      for (let left = brought.reverse(), was = -1; left.length && left.length !== was;) {   // the last to come stands closest, as when they came; someone brought by a newcomer waits for them
        was = left.length; left = left.filter((id) => { const at = order.indexOf(broughtBy(s, id)); if (at < 0) return true; order.splice(at + 1, 0, id); return false; });
        if (left.length === was) order.push(...left);
      }
      s.order = order;
    }
    // C1 The Labyrinth: hedges expire on their caster's own turn (expire below), so a caster who left the fight alive would leave them standing for good.
    function clearLostMazes(s) {
      const lost = (s.arena.objects || []).filter((o) => o.labyrinth && (!s.actors[o.owner] || (s.actors[o.owner].defeated && !s.actors[o.owner].notArrived)));   // notArrived: shrunk to a marble (engine/invasion.js), and coming back
      if (!lost.length) return;
      s.arena.objects = s.arena.objects.filter((o) => !lost.includes(o));
      for (const id of new Set(lost.map((o) => o.owner))) log(s, { kind: "expire", actor: id, tiles: lost.filter((o) => o.owner === id).map((o) => [o.x, o.y]), text: `${s.actors[id]?.name || "The caster"}'s maze falls: its caster is out of the fight.` });
    }
    function beginRound(s) {
      ClassRuntime?.magenta?.roundEnd?.(s, H);   // Invisible Strings: a string stretched past its reach snaps as the round ends
      s.round += 1;
      backToRoll(s);
      if (s.round > 1) ageUnattendedGear(s);
      if (s.round === 1) H.RivalAims?.battleStart?.(s, H);
      if (s.encounterRuntime) {
        H.EncounterRuntime?.settle(s, H);
        if (s.outcome) return;
      }
      H.Christmas?.roundStart(s);   // the daughter's guard (engine/christmas.js)
      H.Invasion?.roundStart(s);   // the marble cracks open (engine/invasion.js); before late arrivals are let in
      H.mysteryTick?.(s);   // Mystery (Muse W2.5): set plans age; stale ones fade unrevealed
      if (s.round === 1) H.animeOrbit?.(s);   // the anime orbit (engine/anime-orbit.js): each Anime Protagonist brings one anime kit
      if (s.round === 1 && s.actors.player && !s.spawnBase) s.spawnBase = H.clone(s.actors.player);   // what spawned bodies are built from (queries.js freshBody): the player before any battle state
      if (s.sealedFight) {
        const SN = typeof module === "object" && module.exports ? require("../sealed-next.js") : globalThis.ConceptCombatSealedNext;
        const driver = SN?.onRound?.(s, H);
        if (driver) H.updateWater?.(s);
        SN?.placeGates?.(s);
        SN?.applyField?.(s);
      }
      if (ClassRuntime?.Teleology) ClassRuntime.Teleology.snapshot(s);   // Causal Snapback: remember this round's start
      s.roundEnvironmentProcessed = false;
      H.submissionRound?.(s);   // Submission: one struggle roll per pressed foe, before holds expire (engine/conditions.js)
      H.Conversion?.roundHook(s, H);   // W1.4: looped contrition rolls + served rounds end (insight/conversion.js)
      H.Courtroom?.advance(s, H);   // W1.3: the court argues one exchange per side per round (law/courtroom.js)
      H.Presence?.roundHook(s, H);   // W2.1: a held path opens the round (presence goes before argument)
      H.Debt?.roundHook(s, H);   // W2.2: interest, lender weakness, default, visits, service
      for (const e of (H.Sealing?.roundHook?.(s, H) || [])) log(s, { kind: "seal", actor: e.foe, text: e.text });   // W2.3: sealed foes may slip their vessels
      for (const a of Object.values(s.actors)) a.reaction = (a.awakened || a.status?.rage) ? 0 : s.rules.reactionsPerRound;   // rage burns the round's reaction; a woken structure has none
      for (const a of Object.values(s.actors)) if ((H.Injury?.gradeOf(a, "head") || 0) === 2 && a.reaction > 0) { a.reaction = 0; log(s, { kind: "injury", actor: a.id, text: `${a.name} is too dazed to answer anything this round (maimed head: no reactions).` }); }
      for (const a of Object.values(s.actors)) if (a.status?.grappled && a.status.grappled.untilRound < s.round) { a.status.grappled = null; log(s, { kind: "expire", actor: a.id, text: `${a.name} breaks free of the hold.` }); }
      for (const a of Object.values(s.actors)) if (a.status?.whatIf && a.status.whatIf.untilRound < s.round) { a.status.whatIf = null; log(s, { kind: "expire", actor: a.id, text: `The draft settles: ${a.name}'s kit is fixed again.` }); }
      if (s.terrainEffects?.length) s.terrainEffects = s.terrainEffects.filter((e) => e.expiresRound == null || s.round < e.expiresRound); clearLostMazes(s);
      log(s, { kind: "phase", text: `Round ${s.round}. Reactions reset (${s.rules.reactionsPerRound} each).` });
      for (const a of Object.values(s.actors)) if (isMonster(a) && a.defeated) { const r = EM.startOfRound(a); if (!r.m.defeated) { Object.assign(a, r.m); for (const ev of r.events) log(s, { ...ev, kind: "monsterRule", tiles: [[a.x, a.y]] }); } }
      for (const a of Object.values(s.actors)) if (a.notArrived && a.arrivesRound <= s.round) {
        const mark = a.arrivesFor && s.actors[a.arrivesFor];
        if (a.arrivesFor && (!mark || (mark.defeated && !mark.notArrived))) {
          H.Rites.retainCaptureHistory(s, a);
          delete s.actors[a.id]; s.order = s.order.filter((id) => id !== a.id);
          log(s, { kind: "arrival", actor: a.id, text: `${a.name} stands down: nothing left to challenge.` });
          continue;
        }
        a.notArrived = false; a.defeated = false;
        log(s, { kind: "arrival", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name} enters the battlefield at the start of round ${s.round}.` });
        H.RivalAims?.onArrival?.(s, a, H);
        if (a.hitSquad === "grey") H.Visitors?.squadArrival(s, a, H);
      }
      H.policeRound(s);   // the Heist: who has the take, and the police who came for it (law/roster.js)
      H.houseRound(s);   // the house: dividend to its side's units beside it; rubble stays down (engine/houses.js)
      H.landRound(s);   // the land's wounds: Gaia may emerge (engine/land.js)
      H.courtRound?.(s);   // Heart Court: one telegraphed act (engine/living-map.js)
      H.advanceTime(s);   // day and night: phase, nightfall creatures, dawn flight (engine.js; rules.time)
      processRandomEvents(s);
      H.waterAgenda?.(s);   // Living Water: the agenda phase, after weather (engine/conditions.js)
      H.driftFloes?.(s);   // Drift Ice: the wind carries the floes and whoever rides them (engine/conditions.js)
      H.Hires?.roundStart(s); H.Greedigut?.onRound?.(s);   // a called merc or mediator arrives (engine/hires.js); Exile G1: Notice lands and the countdown ticks
      { const G = typeof module === "object" && module.exports ? require("../guests/guests.js") : globalThis.ConceptCombatGuests; G?.roundStart?.(s, H); }   // Shaman Totem (SH2): round-based guest clocks tick here
      H.friendRound?.(s);
      H.fishRound?.(s);   // dream fish restock the water (engine/conditions.js)   // a remembered Sasquatch may come to help (engine/tamer.js)
      advanceSuccessionRound(s);
      Propagule()?.growRound?.(s, H);   // Vivipary (VV2): young mangroves on shallow water grow to stage 2 after 3 rounds
      checkOutcome(s);
      if (!s.outcome) updateWildTelegraphs(s);
      if (!s.outcome) Spirit()?.roundHook(s, H);   // group spirit: per-side assessment, cached for the round
      if (!s.outcome) Orders()?.roundHook(s, H);   // talk orders: rout deeds, then every enemy leader calls the shots
      plateHeavyArmor(s);   // before anyone acts, including the opener
      { const last = [], rest = []; for (const id of s.order) { const u = s.actors[id]; if (u?.teaActLastRound === s.round) { delete u.teaActLastRound; last.push(id); } else rest.push(id); } if (last.length) s.order = [...rest, ...last]; }   // Tea T3: accepted guest acts last next turn
      if (!s.outcome) placeBeats(s);   // True Super Speed SS4: each speedster's second beat, half a round after their own slot
    }
    function patchAt(s, x, y) { return (s.successionPatches || []).find(p => p.x === x && p.y === y); }
    function createSuccessionPatch(s, a, x, y, { nurseLog = false, stage = 1, permanent = false, name = "Pioneer Patch", duration = 4, quiet = false } = {}) {
      const patch = { id: `growth-${++s.seq}`, owner: a.id, side: a.side, x, y, name, stage: 1, nurseLog, nurseLogSpent: false,
        permanent, placedRound: s.round, expiresAtRound: permanent ? null : s.round + duration, progressedRound: s.round, ...(quiet ? { quiet: true } : {}) };   // quiet: one of many (Verdance); the cast says it once
      s.successionPatches.push(patch);
      if (stage > 1) setPatchStage(s, patch, stage, "Its starting conditions provide a one-stage head start.");
      if (!quiet) log(s, { kind: "succession", actor: a.id, tiles: [[x, y]], text: `${a.name} establishes ${name} at (${x},${y})${nurseLog ? " on a nurse log" : ""}.`, why: ["Stage 1 provides partial cover; an undisturbed round advances it."] });
      return patch;
    }
    function setPatchStage(s, patch, stage, reason) {
      patch.stage = Math.max(1, Math.min(3, stage));
      patch.progressedRound = s.round;
      const barrier = s.barriers.find(b => b.id === patch.barrierId);
      if (barrier) barrier.coverFraction = patch.stage === 1 ? 0.25 : 0.4;
      if (reason && !patch.quiet) log(s, { kind: "succession", actor: patch.owner, tiles: [[patch.x, patch.y]], text: `${patch.name} reaches stage ${patch.stage}: ${["", "ground cover", "established growth", "mature healing patch"][patch.stage]}.`, why: [reason] });
    }
    function advanceSuccessionRound(s) {
      for (const patch of [...(s.successionPatches || [])]) {
        if (patch.permanent) continue;
        if (patch.expiresAtRound <= s.round) {
          s.successionPatches = s.successionPatches.filter(p => p !== patch);
          s.barriers = s.barriers.filter(b => b.id !== patch.barrierId);
          if (patch.quiet) continue;   // a field of it goes back to the soil and leaves no stumps
          if (!(s.arena.objects || []).some(o => o.x === patch.x && o.y === patch.y)) {   // a finished patch leaves a stump: substrate for Nurse Log
            s.arena.objects.push({ id: `stump-${patch.id}`, type: "stump", name: "Patch stump", x: patch.x, y: patch.y, hp: 8, maxHp: 8, cover: 0.25, sightHeight: 0, blocksMove: false, material: "wood" });
            log(s, { kind: "expire", actor: patch.owner, tiles: [[patch.x, patch.y]], text: `${patch.name} completes its battle cycle and leaves a stump behind.` });
          } else log(s, { kind: "expire", actor: patch.owner, tiles: [[patch.x, patch.y]], text: `${patch.name} completes its battle cycle and fades.` });
        } else if (patch.stage < 3) setPatchStage(s, patch, patch.stage + 1, "One undisturbed round advances the succession state.");
      }
    }
    function disturbSuccession(s, tiles, sourceConcept) {
      for (const [x, y] of tiles || []) {
        const patch = patchAt(s, x, y);
        if (!patch) continue;
        if (patch.nurseLog && !patch.nurseLogSpent) {
          patch.nurseLogSpent = true;
          log(s, { kind: "succession", actor: patch.owner, tiles: [[x, y]], text: `The nurse log absorbs the disturbance to ${patch.name}.`, why: ["Its one-use woody substrate protects the patch from the first reset."] });
        } else {
          if (["Cut-and-fill", "Watershed Terrace"].includes(sourceConcept)) {
            const edge = findOpp("gradingDrainage", "succession", "disrupts", null, "resetGrowth"); if (edge) edgeUsed(s, edge.id);
          }
          if (patch.stage > 1) setPatchStage(s, patch, 1, `${sourceConcept || "A disturbance"} resets growth to the pioneer stage.`);
        }
      }
    }
    // Loan decisions use an ordinary renewal, even before the first turn.
    // Only an actual turn takes an opening override, applies transient losses and logs them.
    function turnIncome(s, a, starting = false) {
      const opening = starting && !s.openingTempoUsed[a.id] ? s.openingTempo[a.id] : undefined;
      const base = Number.isFinite(opening) ? opening : H.Greedigut?.is(a) ? (H.Greedigut.POOL || 60) : H.Tourist?.is(a) ? 80 : H.Pip?.is(a) ? ((H.Pip.RULES?.studyCostAp ?? 25) + 20) : s.rules.actionPointsPerTurn;   // CC1 rework 2: Pip's walk is paced — one study plus two steps a turn, so the way home across the map takes the four studies
      let budget = base + (a.perkApAdd || 0);
      if (starting && a.seaLegsAp) {
        budget += a.seaLegsAp;
        if (!s.preview) { log(s, { kind: "tempo", actor: a.id, text: `${a.name} keeps sea legs: +${a.seaLegsAp} AP this turn.` }); a.seaLegsAp = 0; }
      }
      if (starting) {
        if ((a.status?.exhausted?.until || 0) > s.round) budget -= H.hyperRules?.myol.exhaustedAp || 0;
        if (a.status.inebriated) {
          budget = Math.floor(budget / 2);
          log(s, { kind: "tempo", actor: a.id, text: `${a.name} is inebriated: ${budget} AP this turn.` });
        }
      }
      const band = H.soulBand(a);
      if (starting) delete a.thrillAp;   // set below on the turns it pays, read by Adrenaline Junkie the same turn
      if (band.band === "husk") return 0;
      const thrill = starting && a.returnAp != null ? 0 : H.thrillAp?.(s, a) || 0;   // Thrill Seeker: up to +20 AP as his life falls; Adrenaline Junkie then adds only what is above it. A body just put back together has its own fixed turn (returnAp below)
      budget += thrill;
      if (starting && thrill) { a.thrillAp = thrill; log(s, { kind: "tempo", actor: a.id, text: `${a.name} is enjoying this: +${thrill} AP this turn (Thrill Seeker).` }); }
      if (band.apCut <= 0) return budget;
      const next = Math.min(budget, Math.max(15, budget - band.apCut));   // the floor of 15 never lifts a turn that began below it
      if (starting && next !== budget) log(s, { kind: "ritual", actor: a.id, text: `${a.name}'s thinning soul leaves ${next} action points this turn.` });
      return next;
    }
    function startTurn(s) {
      H.Christmas?.settle(s);   // before this turn's own bleeding or burning
      H.Invasion?.settle(s);
      const a = s.actors[currentId(s)];
      if (s.themedBattle === "undercut" && !s.undercutTaught && !s.preview) { s.undercutTaught = true; log(s, { kind: "lesson", actor: "player", text: "Undercut: cut a trench at (4,5) across the approach. When a foe stands in it, fill beside them: the ground falls at turn end. Dodge clear, or use Dig Out to free a buried ally." }); }
      if (isBeat(s)) return beatTurn(s, a);   // True Super Speed SS4: beat 2 is not an owner turn (no upkeep, ownerTurns holds)
      if (a && H.TitanSlayer?.lift(s, a)) { checkOutcome(s); if (!s.outcome) endTurn(s); return; }   // the Mech's pilot is lifted out: one turn after his call
      const buriedAtStart = !!a?.status?.buried;
      if (buriedAtStart) { a.ownerTurns += 1;
        if (a.ownerTurns >= a.status.buried.freeAt) H.freeGradeBurial(s, a, true);
        else if (!s.preview) { const amount = s.rules.grading.burial.damage[a.status.buried.material] || 4;
          H.hit(s, { id: "collapse", name: "Falling earth", side: "wild" }, a, null, amount, ["Buried under earth."], { label: "Burial", damageType: "nigredo" });
          log(s, { kind: "buriedTick", actor: a.id, target: a.id, amount, tiles: [[a.x,a.y]], text: `${a.name} is hurt by the earth above.` });
          if (a.defeated || s.outcome) { H.corpseSweep?.(s); if (!s.outcome) endTurn(s); return; }
        }
      }
      if (a?.concedeStall && !s.preview && s.film?.kind !== "cardDuel") { a.concedeStall = false; log(s, { kind: "parley", actor: a.id, text: `${a.name} sits out the turn (conceded in a battle of minds).` }); a.tempo = 0; ClassRuntime?.mise?.satOut?.(s, a); endTurn(s); return; }   // Mind duel: a forced stall skips the whole turn
      if (a?.flattened && !a.defeated && !s.preview && s.film?.kind !== "cardDuel") { a.flattened = false; a.popped = true; log(s, { kind: "flattened", actor: a.id, text: `${a.name} peels itself off the ground and sits out the turn (flattened).`, why: ["Animated Body: the first lethal ordinary blow flattens a cartoon once a battle instead of finishing it; the next lethal blow finishes it. Orgonite or a dream lands in full."] }); a.tempo = 0; ClassRuntime?.mise?.satOut?.(s, a); endTurn(s); return; }   // Animated Body AB1a (R-20261122-44)
      if (a?.popped && !s.preview) a.popped = false;   // Animated Body: this turn is its own (a cartoon flattens once a battle, so the next lethal blow finishes it)
      if (a && s.rules.soul && a.maxSoul == null) { a.maxSoul = s.rules.soul.max; if (a.soul == null) a.soul = a.maxSoul; }
      if (a?.husk && !a.status?.buried && s.film?.kind !== "cardDuel") { a.tempo = 0; if (!s.preview) { log(s, { kind: "ritual", actor: a.id, text: `${a.name} is an empty husk and cannot act.` }); ClassRuntime?.mise?.satOut?.(s, a); endTurn(s); } return; }
      if (a && !a.defeated && !s.preview && !s.film) {
        if (H.Parley?.winOver?.(s, a, H)) { a.tempo = 0; ClassRuntime?.mise?.satOut?.(s, a); checkOutcome(s); if (!s.outcome) endTurn(s); return; }   // Chef W4 (CHEF.md 3g(b)): reasonable meal-warmed AI enemy stands down
        H.Parley?.fondHint?.(s, a, H);   // Chef W4 (CHEF.md 3g(c)): hint only for player-controlled units
      }
      // Repeated-channel adaptation measures one attacker's action turn at a time.
      s.turnDamageCounts = {};
      if (!buriedAtStart) a.ownerTurns += 1;
      // The Investor IV1: ledger accrual/expiry after the beat return and ownerTurns tick (never on a beat).
      const ledger = typeof module === "object" && module.exports ? require("../investor/ledger.js") : globalThis.ConceptCombatInvestorLedger;
      const unusedLedger = ledger?.ownerTurnStart(s, a, H);
      if (a?.husk && s.film?.kind !== "cardDuel") { a.tempo = 0; if (!s.preview) endTurn(s); return; }
      H.summonRules?.Tandem?.turnStart(s, a, dist, log);   // Tandem T1: a tandem that starts its turn outside its leash strains for this turn
      H.mysteryTurnStart?.(s, a);   // Mystery (Muse W2.5): on-turn-start set plans fire
      if (a.companion?.card && !a.defeated) { H.Cards.familiarTurn(s, a); a.tempo = 0; if (!s.preview) endTurn(s); return; }   // Battle Cards C3: a card familiar strikes or wards by its card, then its turn ends (no AI, no AP)
      if (H.gamblerOf?.(s, a)) { const hot = (a._unspent ?? 0) >= (H.hyperRules?.heat.unspentAp ?? 40); s.heat = { ...(s.heat || {}), [a.id]: hot ? Math.min(H.hyperRules.heat.max, (s.heat?.[a.id] || 0) + 1) : 0 }; }   // W5.3: rhythm of madness
      H.Contracts?.turn(s,a);
      // Cavalry: +4 movement on his first owner turn only (7 instead of 3; Mala raised it from +3 on 2026-10-13). Steps still cost 10 AP.
      if (traitOn(a, "cavalry") && a.ownerTurns === 1 && !a.cavalryBurst) {
        const already = a.status.moveAdd?.expiresAt > a.ownerTurns ? a.status.moveAdd.amount : 0;
        a.status.moveAdd = { label: "Cavalry", owner: a.id, amount: already + 4, expiresAt: a.ownerTurns + 1 };
        a.cavalryBurst = true;
        log(s, { kind: "effect", actor: a.id, text: `${a.name} opens at a cavalry pace: +4 movement this turn.` });
      }
      // AGI Takeoff Clock: pure takeoff can flip it with few or no immunities (helpers in damage.js).
      if (a.character === "agi" && !a.defeated) {
        const tk = a.takeoff ||= { exp: {}, immune: [], sightings: 0, transcended: 0, completed: 0, taught: 0, paced: false };
        // Data center (content.js rules.dataCenter): while the center of the one who released it stands, each of its
        // turns is worth one more takeoff credit. Credit already banked stays when the building falls. The clock only:
        // the per-turn damage bonus (damage.js takeoffBonus) still counts turns.
        { const DC = s.rules.dataCenter, owner = DC && a.companion && s.actors[a.companion.owner];
          if (owner && !tk.transcended && ClassRuntime?.centerOf(s, owner)) tk.credit = (tk.credit || 0) + DC.creditPerTurn; }
        if (!tk.transcended && (tk.immune.length >= 2 || (a.ownerTurns + (tk.credit || 0)) * (tk.completed ? 2 : 1) >= 6)) { tk.transcended = s.round; log(s, { kind: "transcend", actor: a.id, text: `${a.name} transcends: every opponent now fears it most.`, why: ["2 immunities or takeoff +6: fear aggro."] }); H.PostHuman.join(s, a); }
        if (tk.transcended && !tk.completed && tk.immune.length >= 4 && a.ownerTurns >= 10) { tk.completed = s.round; log(s, { kind: "effect", actor: a.id, text: `${a.name} completes its takeoff: the bonus doubles. Run.`, why: ["4 immunities and takeoff +10: the runaway bad end."] }); }
      }
      EmergentIdeas?.syncSummonWards(s);
      if (EmergentIdeas?.refreshSummonWard(s, a)) log(s, { kind: "emergentIdea", actor: EmergentIdeas.summonerOf(a), target: a.id, text: `${a.name} refreshes its ${a.status.ward.protection}-point Proficient Summoner ward; protection is replaced, never added.` });
      a.moved = false; a.acted = false; a.guardUsedThisTurn = false; a.walkedThisTurn = 0; a.beatNo = 0;   // walkedThisTurn: Lance Charge (the Knight); beatNo: SS4's beat 1
      if (!a.defeated) H.monsterTurnStart(s, a);   // a wrap lapses; a heal cures an infection
      if (isMonster(a) && !a.defeated) monsterApply(s, a, EM.startOfTurn(a, monsterCtx(s)));   // werewolf form and regeneration, fire panic, burning
      if (MaidSystems && a.character === "maid") for (const found of MaidSystems.visibleFilth(s, a, (x, y) => hasSight(s, a.x, a.y, x, y)))
        log(s, { kind: "observe", actor: a.id, tiles: [found.tile], text: `${a.name} spots battle residue at (${found.tile.join(",")})${found.level > 1 ? ` (${found.level} layers)` : ""}.`, why: ["Maintenance Eye reveals the visible residue, not its source."] });
      settleHomeward(s, a);
      if (Climate && s.weatherState && !s.preview && !s.film && !a.defeated && hasTrait(a, "skyReader")) {   // TB2 Sky-Reader (interaction perks S1b): the place survey's forecast card is open, so the two-round forecast shows with no AP spent; logged when it changes
        const ahead = Climate.forecast(s.weatherState, moduleArena(s.arena), { seed: s.seed, round: s.round, rounds: 2 });
        const sky = (i) => Climate.data.weather[ahead[i]?.weather]?.name || ahead[i]?.weather, read = ahead.length ? `Sky-Reader: next round ${sky(0)}${ahead[1] ? `, the round after ${sky(1)}` : ""}.` : "";
        if (read && read !== a.skyRead) { a.skyRead = read; log(s, { kind: "observePlace", actor: a.id, text: read }); }
      }
      if (!s.preview && !s.film && !a.defeated && hasTrait(a, "moonBlood") && H.isNight?.(s)) {   // TB1 Moon Blood (S2): +2 LF at turn start at night
        const before = a.lf; a.lf = Math.min(a.maxLF, a.lf + 2);
        if (a.lf > before) log(s, { kind: "heal", actor: a.id, target: a.id, text: `${a.name} mends under the moon: +${a.lf - before} LF (Moon Blood).` });
      }
      tendPlants(s, a);   // Horticulture Expertise (true-forms.js)
      if (a.communed && !a.defeated && a.lf < a.maxLF) {   // Vegetative Propagation: the holder's plants regrow.
        const owner = s.actors[a.communed.owner];
        if (owner && (owner.traits || []).some((t) => (t.id || t) === "vegetativePropagation")) {
          a.lf = Math.min(a.maxLF, a.lf + 2);
          log(s, { kind: "heal", actor: a.id, text: `${a.name} regrows 2 LF (Vegetative Propagation).` });
        }
      }
      H.Instinct.restTick(s, a);   // Survival Instincts: the belt for the auto-end, the lie's knit, and its clock
      if (a.status.cornerAdvice && a.status.cornerAdvice.expiresAt < a.ownerTurns) a.status.cornerAdvice = null;
      if (a.status.hover && a.status.hover.expiresAt <= a.ownerTurns) {   // Dragon storm wings: the hover ends audibly at its next turn
        a.status.hover = null;
        log(s, { kind: "expire", actor: a.id, text: `${a.name} comes down from the storm.` });
      }
      if (a.status.territory && a.status.territory.expiresAt <= a.ownerTurns) {   // Dragon hoard ward: the claimed ground releases after three turns
        a.status.territory = null;
        log(s, { kind: "expire", actor: a.id, text: `${a.name}'s hoard ward releases the ground.` });
      }
      H.HeldFire?.expire(s, a);
      if (a.status.overwatch && a.status.overwatch.expiresAt <= a.ownerTurns) {   // Overwatch (Muse-2): an unanswered watch expires audibly — the held reaction stays spent
        a.status.overwatch = null;
        log(s, { kind: "expire", actor: a.id, text: `${a.name}'s Overwatch goes unanswered; nobody stepped inside.` });
      }
      { const T = C.concepts.solfeggio?.tones, held = a.status.heldTones;   // Solfeggio: tones knit, the chord sings both ways
        if (held && held.expiresAt <= a.ownerTurns) { a.status.heldTones = null; log(s, { kind: "expire", actor: a.id, text: `${a.name}'s held tones fade.` }); }
        else if (held && !a.defeated) for (const u of Object.values(s.actors).filter((u) => !u.defeated && u.side === a.side && dist(s, a.x, a.y, u.x, u.y) <= 3)) {
          const before = u.lf; u.lf = Math.min(u.maxLF, u.lf + T.toneHeal);
          if (u.lf > before) log(s, { kind: "heal", actor: a.id, target: u.id, text: `${u.name} recovers ${u.lf - before} LF in the held tone.` });
        }
        const chord = a.status.fullChord;
        if (chord && chord.expiresAt <= a.ownerTurns) { a.status.fullChord = null; log(s, { kind: "expire", actor: a.id, text: `${a.name}'s Full Chord fades.` }); }
        else if (chord && !a.defeated) {
          for (const u of Object.values(s.actors).filter((u) => !u.defeated && u.side === a.side && dist(s, a.x, a.y, u.x, u.y) <= T.chordRadius)) {
            const before = u.lf; u.lf = Math.min(u.maxLF, u.lf + T.chordHeal);
            if (u.lf > before) log(s, { kind: "heal", actor: a.id, target: u.id, text: `${u.name} recovers ${u.lf - before} LF in the Full Chord.` });
          }
          for (const u of Object.values(s.actors).filter((u) => !u.defeated && u.side !== a.side && dist(s, a.x, a.y, u.x, u.y) <= T.chordRadius))
            hit(s, a, u, { ability: "fullChord", name: "Full Chord", delivery: "field", damageType: "rubedo" }, T.chordHurt, ["The siege hymn burns enemies inside its radius."]);
        } }
      if ((s.rumors || []).length) {   // Discovery: rumors fade after 2 rounds
        const live = s.rumors.filter((r) => r.expiresRound > s.round);
        if (live.length !== s.rumors.length) { s.rumors = live; log(s, { kind: "expire", actor: a.id, text: "An unverified rumor fades." }); }
      }
      totemTurnStart(s, a);   // ingredient totems: a host's totem buffs allies within 2 as their turns start (spec claude-ingredient-totems-spec)
      cornerAdvice(s, a); callCompanion(s, a); H.Longtermism?.turnStart(s, a);   // class companions (conditions.js); Longtermism bequest and Endowment expiry
      H.sproutSeeds(s, a);   // lodged seeds (Breadfruit Hurl) sprout as the turn starts (resolve.js)
      Propagule()?.ripen(a);   // Vivipary (VV1): a communed red mangrove ripens its propagule at turn start (heirs never ripen)
      H.squeeze(s, a);   // Strong Grip: enemies in this unit's Grapple are hurt as its turn starts (actions.js)
      // Inspiration: being inside a dream, and facing a worthy opponent (a boss), each roll once a battle.
      if (!a.defeated && s.dreamSpace && (!dreamSpaceRules?.contains || dreamSpaceRules.contains(s.dreamSpace, a.x, a.y))) H.Inspiration.roll(s, a, "insideDream");
      if (!a.defeated && Object.values(s.actors).some((u) => u.boss && !u.defeated && u.side !== a.side)) H.Inspiration.roll(s, a, "worthyOpponent");
      // Flow state (Mala, 2026-10-15): a full ult bar supercharges its holder — a small ward now, and a
      // per-turn Inspiration roll. Movement and strikes read the full bar live (engine.js, actions.js), so
      // they fall off the moment the bar is spent; the ward is residual and lasts until something eats it.
      { const F = s.rules.flowState, barFull = !a.defeated && !s.preview && F?.enabled !== false && (a.ultimateCharge ?? 0) >= (s.rules.ultimateChargeMax || 100);
        const gold = !a.defeated && !s.preview && F?.enabled !== false && !!a.form?.golden;   // SR1: gold is flow incarnate — ward only, no bar, no roll
        if (barFull) {
          if (!a.status.ward) a.status.ward = { label: "Flow state", protection: F.ward ?? 3, flow: true };
          else if (a.status.ward.flow) a.status.ward.protection = F.ward ?? 3;   // refresh our own; never touch a real ward
          const n = (a.flowTurns = (a.flowTurns || 0) + 1);
          if (!a.flowOn) { a.flowOn = true; log(s, { kind: "effect", actor: a.id, text: `${a.name} holds a full bar and settles into a flow state: +${F.ward ?? 3} ward, +${F.moveAdd ?? 1} move, harder strikes.`, why: ["Flow state: a supercharged fighter reinforces the body while the ult stays pocketed."] }); }
          if (seededChance(`${s.seed}:flow:${a.id}:${n}`) < (F.inspirationChance ?? 0.15)) H.Inspiration.gain(s, a, 1, `${a.name} holds the charge (flow state). A ${Math.round((F.inspirationChance ?? 0.15) * 100)}% chance, every full-bar turn.`);
        } else { a.flowOn = false;
          if (gold) {
            if (!a.status.ward) a.status.ward = { label: "Golden flow", protection: F.ward ?? 3, flow: true };
            else if (a.status.ward.flow) a.status.ward.protection = F.ward ?? 3;
          } } }
      H.Inspiration?.hardship(s, a);   // Never Give Up (ledgers.js): hardship inspires
      if (ClassRuntime) {   // upkeep, visited tiles, fulcrum and status bleeding
        const hooks = classH();
        if (s.tandemSigils) hooks.onBleed = H.summonRules.Trial.afterHarm;
        ClassRuntime.turnStart(s, a, hooks);
      }
      H.States?.turnStart(s, a);   // States: clocks, adjacency breakers, turn triggers
      if(a.office&&s.round>a.office.until){a.office=null;log(s,{kind:"expire",actor:a.id,text:`${a.name}'s office expires; its permissions end.`});}
      if(a.committed?.expiresAt<=a.ownerTurns){a.committed=null;log(s,{kind:"expire",actor:a.id,text:`${a.name}'s Burn the Boats commitment ends.`});}
      if(a.order){const ord=a.order;a.order=null;if(a.ai){a.pendingOrder=ord;log(s,{kind:"order",actor:a.id,target:ord.by,text:`${a.name} receives an optional Executive Direction for this turn.`});}else log(s,{kind:"order",actor:a.id,target:ord.by,text:`${a.name} may accept or decline ${ord.abilityId} this turn.`});}
      if (a.focus && a.focus.expiresAt <= a.ownerTurns) { log(s,{kind:"expire",actor:a.id,target:a.focus.target,text:`${a.name}'s Focus on ${s.actors[a.focus.target]?.name||"the target"} fades.`}); a.focus=null; }
      for(const k of ["immovable","exposed","attention","rangeBuff","tippingPoint","ambush","slowStart","lockMove","hyphalNet","imaginedRehearsal"]) if(a.status[k]?.expiresAt<=a.ownerTurns){
        if(k==="tippingPoint")log(s,{kind:"expire",actor:a.id,text:`${a.name}'s Tipping Point mark expires without crossing the threshold.`});
        if(k==="attention")log(s,{kind:"expire",actor:a.id,target:a.status[k].target,text:`${a.name}'s Undivided Attention ends.`});
        if(k==="ambush")log(s,{kind:"expire",actor:a.id,text:`${a.name}'s ambush window closes.`});
        a.status[k]=null;
      }
      if (a.status.membrane?.label === "Arcane Membrane" && a.status.membrane.expiresAt <= a.ownerTurns) a.status.membrane = null;   // the rider's membrane is one turn; live membranes keep their own rules
      const expiredTerrain=(s.terrainEffects||[]).filter(e=>e.owner===a.id&&e.expiresAt<=a.ownerTurns);
      s.terrainEffects=(s.terrainEffects||[]).filter(e=>e.expiresRound!=null||s.actors[e.owner]?.ownerTurns<e.expiresAt);
      for (const e of expiredTerrain) {
        if (e.kind === "projection" && e.property === "height") for (const [x,y] of e.tiles || []) {
          const unit = actorAt(s,x,y); if (unit && e.value > heightAt(s,x,y)) applyFall(s,a,unit,e.value,heightAt(s,x,y),false,"the projection reverts");
        }
        if (e.kind === "pastedSteal") H.ClassRuntime?.stolenPasteEnds?.(s, e, H);   // the Mangaka's pasted ward, buff or trait ends; a trait goes home
        if (e.kind === "pastedFragment" && e.owner === a.id && H.ClassRuntime?.builds?.[a.character]?.passives?.ink_reserve && (a.inkReserve || 0) < 3 && a.pf < (a.maxPF ?? s.rules.maxPF)) { a.inkReserve = (a.inkReserve || 0) + 1; a.pf += 1; log(s, { kind: "passive", actor: a.id, text: `${a.name}'s ink comes back: +1 ΦF (Ink Reserve ${a.inkReserve}/3).` }); }
        if (["projection","planView","sectionCut","pastedFragment"].includes(e.kind)) log(s,{kind:"expire",actor:a.id,tiles:e.tiles||[],text:`${a.name}'s ${e.label||({projection:"Orthographic Projection",planView:"Plan View",sectionCut:"Section Cut",pastedFragment:"pasted fragment"}[e.kind])} expires.`});
      }
      for(const o of s.arena.objects||[]) if(o.crownSuppressedUntil&&o.crownSuppressedUntil<=a.ownerTurns){delete o.crownSuppressedUntil;delete o.crownSuppressed;}
      if (a.omen && a.ownerTurns > a.omen.expiresAfterOwnerTurn) { a.omen = null; a.omenApLoss = 0; }
      if (a.status.inebriated && a.status.inebriated.expiresAt < a.ownerTurns) { a.status.inebriated = null; log(s, { kind: "expire", actor: a.id, text: `${a.name} sobers up.` }); }
      a.tempoSpent = 0; a.actionsThisTurn = 0;
      const firstBudget = turnIncome(s, a, true);
      H.steadyNerve?.(s, a);
      s.openingTempoUsed[a.id] = true;
      const tallyFloor = H.Tally?.turnStart(s, a) || 0;   // the ledger boss: loans fall due, collection leaves a floor (engine/tally.js)
      const bankHeld = ClassRuntime?.Teleology?.holdsRetro(a) && (a.bankedTempo || 0) > 0;   // Echo Return: the bank waits for its release
      const rested = H.Interact?.rested(s, a, a.bankedTempo || 0, H) || 0;   // IX1: a sit on a bench pays once, here, on top of the bank and before the debt
      const banked = (bankHeld ? 0 : a.bankedTempo) + rested, debtPaid = Math.min(a.tempoDebt || 0, Math.max(0, firstBudget + banked - tallyFloor));
      a.tempoDebt = Math.max(0, (a.tempoDebt || 0) - debtPaid); a.tempo = firstBudget + banked - debtPaid; a.tempoCapacity = Math.max(1, a.tempo); if (!bankHeld) a.bankedTempo = 0;
      if (a.returnAp != null) { a.tempo = a.returnAp; a.tempoCapacity = Math.max(1, a.returnAp); a.returnAp = null; }   // Ajin R1: a reconstituted caster acts on 50 AP, not the turn income
      H.TitanSlayer?.callIn(s, a);   // the Mech's pilot radios for a lift
      H.TitanSlayer?.slowed(s, a);   // the Limb gun's slow: half the turn's AP for a worn Colossus
      if (a.boss && a.conditions?.enraged) { const bonus=bossRules?.data?.conditions?.enraged?.mods?.apPerTurnAdd || 0; a.tempo+=bonus; a.tempoCapacity+=bonus; if(bonus)log(s,{kind:"tempo",actor:a.id,text:`Enraged force adds ${bonus} AP to ${a.name}'s turn.`}); }
      if (ClassRuntime?.turnBudget) ClassRuntime.turnBudget(s, a, classH());   // Hypebeast: aura, hype field, Cultural Moment (rules.hype)
      if (a.status?.woozy) { const w = a.status.woozy; if (w.left > 0) { const lost = Math.min(a.tempo, w.apLoss || 25); a.tempo -= lost; w.left -= 1; log(s, { kind: "tempo", actor: a.id, text: `${a.name} is woozy from surgery: ${lost} fewer AP this turn.` }); } else a.status.woozy = null; }   // the Lab's anaesthetic (account/surgery.js)
      H.fruitTurnStart?.(s, a);   // Sinkerfruit: a Weather Front grows, and foes standing in one lose action points
      if (debtPaid) log(s, { kind: "tempo", actor: a.id, text: `${a.name} pays ${debtPaid} AP of tempo debt${a.tempoDebt ? ` (${a.tempoDebt} remains)` : ""}.` });
      if (unusedLedger) {
        a.opportunityCostUsed = true;
        a.tempoDebt += 15;
        log(s, { kind: "insight", actor: a.id, target: unusedLedger, insight: "opportunityCost", debt: 15,
          text: `Opportunity Cost. ${a.name} let a ledger expire unused and owes 15 AP next turn.` });
      }
      H.Debt?.turnStart(s, a, H);   // W2.2: prison skips; earned tempo auto-pays the book
      H.restitutionDue?.(s, a);   // property rights: a restitution debtor pays its installment (engine/houses.js)
      if (a.status?.foldedAway && s.film?.kind !== "cardDuel") { a.tempo = 0; if (!s.preview) { log(s, { kind: "effect", actor: a.id, text: `${a.name} sits out the turn inside the Clown's pocket.` }); ClassRuntime?.mise?.satOut?.(s, a); endTurn(s); } return; }   // Clown SA4a: pocketed bodies sit out before later AP additions
      if (H.chanted?.(s, a.id)) { a.tempo = 0; log(s, { kind: "ritual", actor: a.id, text: `${a.name} hangs suspended in a capture chant and cannot act.` }); }   // a dream creature being taken into a bead
      const cardStunned = !!a.status.stun;   // Card Game CG1: remember stun before it clears, so a stunned duelist misfires once continueTurnStart runs
      if (a.status.stun) {
        const lost = Math.min(a.tempo, a.status.stun.points);
        a.tempo -= lost; a.status.stun = null;
        log(s, { kind: "stun", actor: a.id, text: `${a.name} starts stunned and loses ${lost} action points (${a.tempo} remain).`, why: ["Stun removes a fixed portion of this turn's action budget; it does not skip the whole turn."] });
      }
      // C17 shade rest: start a turn on a shaded tile under sun or heat and the rest is worth action points. It has to
      // be here, after the refill: a gift made at the end of the last turn would be overwritten.
      if (Climate && s.weatherState && SHADE.weather.includes(s.weatherState.id) && !a.defeated && Climate.microclimate(moduleArena(s.arena), Climate.sky(s)).at(a.x, a.y)?.shade) {
        a.tempo += SHADE.ap; a.tempoCapacity += SHADE.ap; (s.shadeLog ||= []).push({ actor: a.id, round: s.round, ap: SHADE.ap });
        log(s, { kind: "climate", actor: a.id, tiles: [[a.x, a.y]], shadeRest: SHADE.ap, text: `${a.name} rested in the shade: +${SHADE.ap} action points this turn.` });
      }
      // Highland Facade (NA2): the terrace mark pays +10 AP here, after the refill, the same site as shade rest.
      if (a.highlandFacade) {
        const due = a.highlandFacade.due;   // keep the due turn before the mark is cleared
        a.highlandFacade = null;
        if (a.ownerTurns <= due && !a.defeated && !H.chanted?.(s, a.id)) {
          const HIGHLAND_AP = 10;
          a.tempo += HIGHLAND_AP; a.tempoCapacity += HIGHLAND_AP;
          (s.highlandLog ||= []).push({ actor: a.id, round: s.round, ap: HIGHLAND_AP });
          log(s, { kind: "effect", actor: a.id, tiles: [[a.x, a.y]], highlandFacade: HIGHLAND_AP, text: `${a.name} rested on the vow and the height: +10 action points this turn (Highland Facade).` });
        }
      }
      ritualTick(s, a);
      riteTick(s, a);   // Rites (Muse-2): the bank hold ticks beside the capture chant
      H.FireDance?.turnStart(s, a);   // Fire Dance D1/D2: soak/defeat breaks; Lava heat scorches foes beside a link
      poisonTick(s, a);   // after the turn's action points are set, so the loss is felt this turn
      H.Cryptobiosphere?.turnStart?.(s, a);   // CB2 Spore Veil: 10 AP for starting a turn inside
      coilTick(s, a);   // S3 Crushing Coil: a foe held in water by the Tidewrestler pair takes 4 at their turn start
      if (H.Injury?.bleedTick(s, a)) { endTurn(s); return; }   // wound-bleed is honest LF damage: a corpse yields the turn
      if (a.status.catharsis && a.status.catharsis.expiresAt <= a.ownerTurns) a.status.catharsis = null;
      if (a.status.catharsis) a.tempo += a.status.catharsis.apPerTurnAdd || 0;
      if (a.delegatedApAdd) { a.tempo += a.delegatedApAdd; log(s, { kind: "effect", actor: a.id, text: `${a.name} acts on delegated judgment: +${a.delegatedApAdd} AP this turn.` }); a.delegatedApAdd = 0; }
      if (a.dazzleApLoss) {
        const lost=Math.ceil(a.tempo*a.dazzleApLoss);a.tempo-=lost;delete a.dazzleApLoss;
        log(s,{kind:"dazzle",actor:a.id,text:`${a.name} is dazzled and loses ${lost} AP (25% of this turn’s budget).`});
      }
      if (a.insightApLoss) {
        const lost = Math.ceil(a.tempo * a.insightApLoss); a.tempo -= lost; a.insightApLoss = 0;
        log(s, { kind: "insight", actor: a.id, text: `${a.name} loses ${lost} AP from Frighten.` });
      }
      if (a.omenApLoss && a.omen) {
        const lost = Math.ceil(a.tempo * a.omenApLoss); a.tempo -= lost;
        log(s, { kind: "insight", actor: a.id, text: `${a.name} loses ${lost} AP from the omen.` });
      }
      if (a.nextActionCostAdd) { const extra = a.nextActionCostAdd, lost = Math.min(a.tempo, extra); a.tempo -= lost; a.nextActionCostAdd = 0; log(s, { kind: "insight", actor: a.id, text: `${a.name}'s first action costs ${extra} extra AP; ${lost} AP is removed from this turn.` }); }
      if (a.standDownUntil && s.round > a.standDownUntil) a.standDownUntil = 0;
      if (a.forceTargetUntil && s.round > a.forceTargetUntil) { a.forceTarget = null; a.forceTargetUntil = 0; }
      if (a.truceUntil && s.round > a.truceUntil) { a.truceWith = null; a.truceUntil = 0; }
      if (a.noDeceptionUntil && s.round >= a.noDeceptionUntil) a.noDeceptionUntil = 0;
      if (a.protectAlly) {
        const ally = s.actors[a.protectAlly]; a.protectAlly = null;
        if (ally && !ally.defeated) { ally.status.guard = { label: "Shielding an ally", owner: a.id, expiresAt: ally.ownerTurns + 1, multiplier: 0.7 };
          log(s, { kind: "insight", actor: a.id, target: ally.id, text: `${a.name} spends this turn shielding ${ally.name}; incoming damage is reduced by 30%.` }); a.tempo = 0; }
      }
      if (ClassRuntime?.builds?.[a.character]?.passives?.established_guard) a.guardTile = [a.x, a.y];
      log(s, { kind: "turn", actor: a.id, text: `${a.name}'s turn.` });
      log(s, { kind: "tempo", actor: a.id, text: `${a.name} has ${a.tempo} action points${banked - rested > 0 ? ` including ${banked - rested} banked` : ""}${a.tempoDebt ? `; ${a.tempoDebt} AP debt carries forward` : ""}.` });
      Performers?.turnBudget(s,a,classH());
      continueTurnStart(s, cardStunned);
    }
    // Split from startTurn so a turn-start response window can pause and resume it.
    function continueTurnStart(s, cardStunned = false) {
      const a = s.actors[currentId(s)];
      if (!a) return advance(s);   // the current actor vanished mid-start (an expiring cameo forgets itself): keep advancing
      if (s.pending && !s.outcome) { s.pending.resumeTurnStart = true; return; }   // MCR-01: a turn-start card window finishes first; closeInner resumes us. No open window reaches the scheduled loop below.
      // 1. scheduled turn-start events, stable creation order, defeat checked after each
      const due = s.scheduled.filter((e) => e.trigger.actor === a.id).sort((p, q) => p.seq - q.seq);
      for (const ev of due) {
        s.scheduled = s.scheduled.filter((e) => e !== ev);
        H.Exposure.arriving(s, ev);
        if (s.rules.delayedResponseWindow && ev.inst.tiles) {
          const src = s.actors[ev.owner];
          log(s, { kind: "delayed", actor: ev.owner, tiles: ev.inst.tiles, text: `Turn-start trigger: ${src.name}'s ${ev.inst.name} arrives at the start of ${a.name}'s turn.` });
          const defenders = opponentsOn(s, src, ev.inst.tiles);
          const rescuers = H.lineRescuers(s, ev.inst, defenders);
          if (rescuers.length || defenders.some((d) => d.reaction > 0)) {
            s.phase = "response";
            s.pending = { inst: ev.inst, attacker: ev.owner, defenders: defenders.map((d) => d.id).concat(rescuers), responded: [], resume: true };
            if (rescuers.length) s.pending.rescuers = rescuers;
            log(s, { kind: "announce", actor: ev.owner, tiles: ev.inst.tiles, text: `${ev.inst.name} is landing on the marked tiles.`,
              why: defenders.map((d) => d.reaction > 0 ? `${d.name} may spend the reaction to guard or reposition up to ${H.Injury.dodgeReach(s, d)} tiles.` : `${d.name} has no reaction left.`) });
            return skipUnable(s);
          }
          resolveDelayed(s, ev.owner, ev.inst);
        } else resolveScheduled(s, ev);
        if (s.outcome) return;
      }
      if (a.defeated) return advance(s);
      if (a.summon?.order && summonRules?.Tandem?.strained(a)) {   // Tandem T1: a strained tandem cannot fire the ultimate it was ordered; the order lapses
        a.summon.order = null; a.summon.holdPosition = false;
        log(s, { kind: "tandem", actor: a.id, text: `${a.name} is strained: the ordered ultimate does not fire.`, why: ["Strained (R-20261114-33): for a turn a tandem can only move and guard."] });
      }
      if (a.summon?.order && summonRules) {
        const result = summonRules.resolveUltimate(summonSnapshot(s), a);
        a.summon.order = null; a.summon.holdPosition = false; a.summon.ultimateUsed = true;
        log(s, result.event);
        applySummonUltimateEffects(s, a, result.effects);
        if (!s.outcome) { a.tempo = 0; endTurn(s); }
        return;
      }
      refreshDrowning(s, a);
      H.deepBreathTick?.(s, a);
      for (const unit of Object.values(s.actors)) H.speedSync(s, unit);   // True Super Speed: a slow or a stagger that ran out above gives the blur back (every unit, so the first turn of a battle marks them all)
      if (a.status.drowning && hasTrait(a, "gills")) a.status.drowning = null;
      // Drowning is checked before the turn-start status sweep. Check the owner's clock here too.
      const rope = a.status.makeFast, tied = rope && s.actors[rope.owner]?.ownerTurns < rope.expiresAt;
      if (a.status.drowning && !tied && a.status.drowning.nextTickAtOwnerTurn <= a.ownerTurns) {
        a.status.drowning.nextTickAtOwnerTurn = a.ownerTurns + 1;
        const deepMul = a.status.drowning.deep || 1;
        const drownLF = Math.round(8 * deepMul * (a.passives?.drowningDamageMul || 1));   // Supers who sink like a stone drown faster; deep drowning escalates 8 -> 16 -> 24 (BD1)
        if (a.status.drowning.deep) a.status.drowning.deep += 1;
        const lost = hit(s, { id: "drowning", name: "Drowning", side: "wild" }, a, null, drownLF, ["Water exposure."], { label: "Drowning", damageType: "rubedo" });
        log(s, { kind: "drowning", actor: a.id, target: a.id, amount: lost, tiles: [[a.x, a.y]], text: `${a.name} is drowning and loses ${lost} LF.`, why: ["Drowning threatens 8 LF at turn start (escalating below the surface) until you recover footing, surface, or leave water."] });
        if (a.defeated || s.outcome) { H.deepDeathCheck?.(s); return; }
      }
      if (s.terrainEffects?.length && H.KaijuMoves?.crawl(s, a, "starts a turn on")) return;
      // 2. expiries whose boundary is this owner's turn start
      expire(s, a);
      syncTrueFormFields(s);                                                    // true forms: imaginary friends, field expiry
      if (a.summon?.trueForm && a.summon.technique) { runTrueFormTechnique(s, a); if (s.outcome || a.defeated) return; }
      // Dream Space uses the caster's full ultimate bar as a four-turn clock.
      if (dreamSpaceRules && s.dreamSpace?.owner === a.id) {
        const previousField = s.dreamSpace;
        const clock = dreamSpaceRules.casterTurnStart(a, s.dreamSpace);
        Object.assign(a, clock.caster); s.dreamSpace = clock.field;
        for (const ev of clock.events || []) log(s, ev);
        if (!s.dreamSpace) { closeDreamSummons(s, previousField); closeDreamTreeants(s, previousField); }
        else H.lucidTurnStart?.(s, a);   // Lucid Dreaming LD1: shaped pieces rise, +1 Lucidity, or the crafted dream fades
      }
      if (Auras && a.aura) { Auras.turnStart(s, a, auraH()); if (s.outcome) return; }   // Auras: drain, stage, per-turn ring effects
      if (Vows) Vows.turnStart(s, a, { log });   // Vows: Spent Tomorrow, Rooted breaches, vows ending with their source
      // 3. regenerate ΦF
      const before = a.pf, dreamMods = dreamSpaceRules?.modsFor(a, s.dreamSpace, s.arena.objects) || {}, growth = patchAt(s, a.x, a.y);
      const rawRegen = s.rules.pfRegen - (a.mirrorScar || 0) + (a.passives?.pfRegenAdd || 0) + (dreamMods.pfRegenAdd || 0) + (growth?.side === a.side && growth.stage >= 2 ? 1 : 0);
      const band = H.soulBand(a);
      const regen0 = band.band === "husk" ? 0 : Math.max(0, rawRegen - band.pfCut);
      let regen = H.fruitRegen ? H.fruitRegen(s, a, regen0) : regen0;   // Sinkerfruit: no regen while damped
      if (a.status?.disheartened) regen = regen * (a.status.disheartened.regenMul ?? 0.9);   // Room of Trials Disheartened (R-20261128-04): carry the fraction; a rounded 10% of 3 is a no-op
      a.pf = Math.min(a.maxPF, a.pf + regen);
      if (a.pf > before) log(s, { kind: "resource", actor: a.id, text: `${a.name} regenerates ${a.pf - before} ΦF (${a.pf}/${a.maxPF}).` });
      if ((a.passives?.freeObservePerTurn || 0) > 0) a.codexObserve = a.passives.freeObservePerTurn;   // Wizard's codex: the free look refills each turn
      if (ClassRuntime?.Teleology) ClassRuntime.Teleology.turnStart(s, a, { log });   // Teleology: ΦF debts pay from the pool, then paradox counts
      if (a.soulOf && !a.defeated && !H.astralUpkeep(s, a)) { endTurn(s); return; }   // the soul pays ΦF to stay out, or snaps back and loses the turn
      H.courtTend?.(s, a);   // Heart Court: living ground mends while Tended (engine/living-map.js)
      { // Settlement: the Keep heals adjacent allies at their turn starts (Mala, 2026-10-19).
        const keep = (s.arena.objects || []).find((o) => o.type === "keep" && (o.hp ?? 0) > 0 && o.side === a.side && Math.max(Math.abs(o.x - a.x), Math.abs(o.y - a.y)) === 1);
        if (keep && !a.defeated && a.lf < a.maxLF) { const healed = Math.min(4, a.maxLF - a.lf); a.lf += healed; log(s, { kind: "heal", actor: keep.owner, target: a.id, tiles: [[a.x, a.y]], text: `${a.name} recovers ${healed} LF beside the Keep.` }); } }
      H.formsTurnStartFor?.(s, a);   // learned forms: curse marks fire, acquired units go home, Platform lifts allies
      if (a.form?.learned && bossRules?.holdTick) {   // learned forms: drain ΦF, then LF; molt, takeoff, rent, dread
        const held = bossRules.holdTick(a, H.formCtx(s, a)); const hadSprite = "sprite" in held.player, hadGun = "gun" in held.player;
        Object.assign(a, held.player); if (!hadSprite) delete a.sprite; if (!hadGun) delete a.gun; if (!held.player.form) a.form = null;
        for (const ev of held.events) log(s, { ...ev, tiles: [[a.x, a.y]] });
      }
      if (a.form?.golden && a.form?.held && bossRules?.goldHoldTick) {   // gold overtime: drain ΦF, then its own pool; ejection at 10%
        const held = bossRules.goldHoldTick(a, H.formCtx(s, a)); const hadSprite = "sprite" in held.player, hadGun = "gun" in held.player;
        Object.assign(a, held.player); if (!hadSprite) delete a.sprite; if (!hadGun) delete a.gun; if (!held.player.form) a.form = null;
        for (const ev of held.events) log(s, { ...ev, tiles: [[a.x, a.y]] });
      }
      if (dreamMods.apPerTurnAdd) {
        a.tempo = Math.max(0, a.tempo + dreamMods.apPerTurnAdd); a.tempoCapacity += dreamMods.apPerTurnAdd;
        const hole = hasTrait(a, "trepanation") && (!s.dreamSpace || !dreamSpaceRules.contains(s.dreamSpace, a.x, a.y));
        log(s, { kind: "dreamSpace", actor: a.id, text: hole ? `Trepanation costs ${Math.abs(dreamMods.apPerTurnAdd)} action points.` : `Dream Space adds ${dreamMods.apPerTurnAdd} action points to this turn.` });
      }
      // 4. pending secondary swap activates
      if (a.pendingSwap) {
        a.secondary = a.pendingSwap; a.pendingSwap = null;
        log(s, { kind: "swap", actor: a.id, text: `${a.name}'s new secondary, ${conceptName(a.secondary)}, is now usable.` });
      }
      H.Presence?.startShaken(s, H, a);
      splitBeat(s, a);   // True Super Speed SS4: half now, half in the second beat
      if (s.film?.kind === "cardDuel" && !s.preview && CardGame()?.onDuelTurnStart(s, a, { wasStunned: cardStunned }, H)) return;
      if (a.tempo <= 0 && s.film?.kind !== "cardDuel") { log(s, { kind: "tempo", actor: a.id, text: `${a.name} has no action points after debt and turn-start effects; the turn passes.` }); endTurn(s); }
      else refreshEncounterRuntimeInput(s);
    }
    function refreshEncounterRuntimeInput(s) {
      if (s.encounterRuntime && H.decider(s)?.kind === "turn") H.EncounterRuntime?.inputReady(s, s.actors[currentId(s)], isBeat(s), H);
    }
    function summonSnapshot(s) { return { round: s.round, width: s.arena.w, height: s.arena.h,
      units: [...Object.values(s.actors), ...(s.wild || []).filter(m => !(m.form === "field" && m.owner != null)).map(m => ({ ...m, wild: true }))] };   // living tiles L3: a seeded mat has a side but it is ground, not a body to heal or hunt
    }
    function applySummonUltimateEffects(s, summon, effects = []) {
      for (const effect of effects) {
        const target = s.actors[effect.target] || (s.wild || []).find(m => m.id === effect.target);
        if (effect.kind === "dispelTiles") {
          const tiles = new Set((effect.tiles || []).map(([x,y]) => key(x,y)));
          const removed = s.barriers.filter(b => s.actors[b.owner]?.side === effect.ownerSide && tiles.has(key(b.x,b.y)) && (b.protection || b.blocksSight || b.concept === "parry"));
          s.barriers = s.barriers.filter(b => !removed.includes(b));
          for (const ev of s.scheduled.filter(e => s.actors[e.owner]?.side === effect.ownerSide && (e.inst.tiles || []).some(([x,y]) => tiles.has(key(x,y))))) {
            s.scheduled = s.scheduled.filter(e => e !== ev);
            log(s, { kind: "cancel", actor: summon.id, text: `${ev.inst.name} is stripped from the committed area.` });
          }
          log(s, { kind: "summonUltimate", actor: summon.id, tiles: effect.tiles, text: `${summon.name}'s ultimate strips hostile barriers, wards, parries and marked delayed strikes in the announced area.` });
          continue;
        }
        if (!target || target.defeated) continue;
        target.status ||= {}; target.ownerTurns ||= 0;
        // R3: "for N turns" means N of the target's own turns. ownerTurns ticks as a turn starts, so a target that is not
        // mid-turn needs one more (as Forced March, true-forms.js); the summon firing on its own turn is the current actor.
        const status = effect.status || {}, ttl = Math.max(1, status.duration || 1) + (currentId(s) === target.id ? 0 : 1);
        const named = (fallback) => summonRules?.statusLabel?.(status.id, fallback) || fallback;   // R3: the label comes from the status id
        if (effect.kind === "heal") {
          const before = target.lf; target.lf = Math.min(target.maxLF || target.lf, target.lf + effect.amount);
          if (effect.amount || target.lf > before) log(s, { kind: "heal", actor: summon.id, target: target.id, tiles: [[target.x,target.y]], text: `${target.name} recovers ${target.lf-before} LF from ${summon.name}'s ultimate.` });
          if (status.shareDamage) target.status.sharedBurden = { label: named("Shared Burden"), owner: target.id, expiresAt: target.ownerTurns + ttl, group: summon.summon.owner, ...(status.carry ? { carrier: summon.id } : {}) };
        } else if (effect.kind === "status") {
          if (status.damageTakenMul) target.status.lawsProtection = { label: named("The King's Law"), owner: target.id, expiresAt: target.ownerTurns + ttl, multiplier: status.damageTakenMul };
          if (status.rooted) target.status.rooted = { label: named("Bound by the Law"), owner: target.id, expiresAt: target.ownerTurns + ttl };
          if (status.moveAdd) target.status.moveAdd = { label: named("New Rules"), owner: target.id, expiresAt: target.ownerTurns + ttl, amount: status.moveAdd };
          if (status.resistSeenChannels) target.status.rememberedThreats = { label: named("Remembered Threats"), owner: target.id, expiresAt: target.ownerTurns + ttl, multiplier: status.resistSeenChannels };
          if (status.damageMul || status.lockTarget) target.status.onePossession = { label: named("One Possession"), owner: summon.id, expiresAt: summon.ownerTurns + ttl, multiplier: status.damageMul || 1, targetId: status.lockTarget ? (effect.targetId || s.playerTarget || null) : null };
          if (status.durationAdd && target.summon && !target.summon.untimed && target.summon.turnsLeft != null) { target.summon.turnsLeft += status.durationAdd; log(s, { kind: "summon", actor: target.id, text: `${target.name} stays ${status.durationAdd} more turn${status.durationAdd > 1 ? "s" : ""} on the field (${target.summon.turnsLeft} left).` }); }   // One More Possession: "+1 turn on the field"
          if (status.routeBudgetAdd) target.status.routeBudget = { label: named("Open Horizon"), owner: target.id, expiresAt: target.ownerTurns + ttl, amount: status.routeBudgetAdd };
          if (status.shareDamage) target.status.sharedBurden = { label: named("Shared Burden"), owner: target.id, expiresAt: target.ownerTurns + ttl, group: summon.summon.owner, ...(status.carry ? { carrier: summon.id } : {}) };
        } else if (effect.kind === "damage") {
          hit(s, summon, target, { name: summonRules.data.summons[summon.summon.key].ultimate.name, ability: `summonUltimate:${summon.summon.key}`, tier: "ultimate", damageType: effect.channel || "nigredo" }, effect.potency, ["The committed summon ultimate resolves after its announced response window."], { label: summonRules.data.summons[summon.summon.key].ultimate.name });
        } else if (effect.kind === "stun") {
          const resisted = effect.resistedByGuard && target.status.guard;
          if (!resisted) addStun(s, summon, target, effect.points);
          else log(s, { kind: "resist", actor: target.id, target: target.id, text: `${target.name} resists ${summon.name}'s command by guarding.` });
        } else if (effect.kind === "dispel") {
          for (const statusKey of ["ward", "parry", "delayedStrike"]) target.status[statusKey] = null;
        }
      }
    }
    function expire(s, a) {
      const n = a.ownerTurns;
      if (s.arena.objects?.some(o => o.type === "breakwaterStone" && o.owner === a.id && n > o.expiresAt)) {
        s.arena.objects = s.arena.objects.filter(o => o.type !== "breakwaterStone" || o.owner !== a.id || n <= o.expiresAt);
        log(s, { kind: "expire", actor: a.id, text: a.name + "'s Breakwater stones settle back into the ground." });
      }
      // Entangled runs on the victim's clock: expiresAt names the last held turn, tangleCut reads
      // ownerTurns <= expiresAt, and the clear below fires at ownerTurns > expiresAt. A wild number joins
      // that clock here: held this turn, cleared at the next start. The wild save (engine.js saveWildWorld)
      // only wraps numbers for this reason: an object there is the actor's own mark riding the snapshot,
      // and re-wrapping it nests { lostMove: {...} } and refreshes the deadline. Owner-tagged marks (Esker)
      // skip the caster sweep below and clear here instead, on the victim's counter.
      if (typeof a.status.entangled === "number") a.status.entangled = { lostMove: a.status.entangled, expiresAt: n };
      const expiring = s.barriers.filter((b) => !b.permanent && b.owner === a.id && b.expiresAt <= n);
      for (const b of expiring) {
        const label = b.passiveGround ? "Gardener mulch" : b.concept === "berm" ? "Berm" : b.concept === "swale" ? "Bioswale" : b.concept === "foldCrossing" ? "paper crossing" : b.concept === "foldPanel" ? "folded panel" : b.concept === "fog" ? "Fog" : b.concept === "smoke" ? "Smoke" : "Shield Wall";
        log(s, { kind: "expire", actor: a.id, text: (b.concept === "foldCrossing" || b.concept === "foldPanel") ? `${a.name}'s ${label} at (${b.x},${b.y}) unfolds (its ${b.duration} owner turns are up); everyone stays where they stand.` : `${a.name}'s ${label} at (${b.x},${b.y}) expires (its ${b.duration} owner turns are up).` });
      }
      s.barriers = s.barriers.filter((b) => !expiring.includes(b));
      const expHedges = (s.arena.objects || []).filter((o) => o.labyrinth && o.owner === a.id && o.expiresAt <= n);   // C1: hedge objects expire on the caster's clock, like barriers
      if (expHedges.length) log(s, { kind: "expire", actor: a.id, tiles: expHedges.map((o) => [o.x, o.y]), text: `${a.name}'s maze falls: its last ${expHedges.length === 1 ? "hedge is" : `${expHedges.length} hedges are`} gone (its ${expHedges[0].duration || 3} owner turns are up).` });
      s.arena.objects = (s.arena.objects || []).filter((o) => !expHedges.includes(o));
      s.treeBraces=(s.treeBraces||[]).filter(b=>b.expiresAt>n||b.owner!==a.id);
      for (const b of expiring.filter((b) => b.heightDelta)) for (const actor of Object.values(s.actors).filter((x) => !x.defeated && x.x === b.x && x.y === b.y))
        applyFall(s, actor, actor, b.heightDelta, 0, true, "the earthwork settles");
      for (const t of Object.values(s.actors)) for (const k of Object.keys(t.status)) {
        const st = t.status[k];
        if (k !== "entangled" && st && st.owner === a.id && st.expiresAt <= n) {   // entangled keeps its victim clock below even when a caster's name is on it
          t.status[k] = null;
          log(s, { kind: "expire", actor: t.id, text: `${t.name}'s ${st.label} expires at ${a.name}'s turn start.` });
        }
      }
      for (const k of ["silenced", "bleed"]) if (a.status[k]?.until != null && a.status[k].until < n) a.status[k] = null;   // `until` marks end quietly: clear the spent mark so no card or singer reads it
      if (a.status.entangled && a.status.entangled.expiresAt < n) { a.status.entangled = null; log(s, { kind: "expire", actor: a.id, text: `${a.name}'s entanglement clears.` }); }
    }
    // ── Ingredient totems (spec claude-ingredient-totems-spec T1). A totem is a state on its host, never a unit.
    function totemTurnStart(s, a) {
      const IG = H.Communion?.ingredients; if (!IG || !a || a.defeated) return;
      const done = new Set();   // two totems of one kind do not stack on one ally
      for (const h of Object.values(s.actors)) {
        const t = h.totem; if (!t || h.defeated || h.side !== a.side || done.has(t.kind) || dist(s, h.x, h.y, a.x, a.y) > IG.rules.radius) continue;
        const def = IG.totems[t.kind]; if (!def) continue; done.add(t.kind);
        if (def.heal && a.lf < a.maxLF) { const n = Math.min(def.heal, a.maxLF - a.lf); a.lf += n; log(s, { kind: "heal", actor: h.id, target: a.id, text: `The ${t.name} mends ${a.name}: +${n} LF.` }); }
        if (def.phi && a.pf < a.maxPF) { const n = Math.min(def.phi, a.maxPF - a.pf); a.pf += n; log(s, { kind: "effect", actor: h.id, target: a.id, text: `The ${t.name} restores ${n} ΦF to ${a.name}.` }); }
        if (def.cleanse && !t.cleansed.includes(a.id)) {
          const k = IG.rules.tofuCleanses.find((key) => a.status?.[key]);
          if (k) { a.status[k] = null; t.cleansed.push(a.id); log(s, { kind: "effect", actor: h.id, target: a.id, text: `The ${t.name} eases ${a.name}: ${k} ends.` }); }
          else if (H.Injury?.ease(s, h, a).length) t.cleansed.push(a.id);
        }
      }
    }
    function totemTurnEnd(s, a) {
      const t = a?.totem; if (!t) return;
      if (a.defeated) { a.totem = null; return; }
      if (a.totemWokeTurn === a.ownerTurns) return;   // the turn she woke it does not count
      t.turnsLeft -= 1;
      if (t.turnsLeft <= 0) { a.totem = null; log(s, { kind: "totem", actor: a.id, text: `The ${t.name} goes back to sleep.` }); }
    }
    function endTurn(s) {
      const a = s.actors[currentId(s)];
      // LB0 rework 2 (R-20261222-44): the no-ring-out window ends when the marked fighter's own turn ends. A basic
      // Shove spares through the victim's next turn so it can step back; still off the clay at its end, it is out.
      // (Previews never take this branch: the sumoStepBack term in ai.js stepBackValue carries the foresight instead.)
      if (!s.preview && !s.outcome && !s.film && s.modeSetup?.mode === "sumo" && a && !a.defeated && a.noRingOutOwnerTurns != null) {
        if (H.modeRules?.onClay && !H.modeRules.onClay(s.modeSetup, a.x, a.y)) log(s, { kind: "ringOut", tiles: [[a.x, a.y]], text: H.modeRules.markRingOut(a, null, a.id !== currentId(s)) });
        delete a.noRingOutOwnerTurns;
      }
      if (a?.summon?.gliding) summonRules?.endGlide?.(s, a, log);   // FW2: the Cat-Owl's call glide ends with its first own turn, before any early return below
      if (s.gradingChanged?.length) { H.beginGradeSettle(s, a); return; }
      if (a?.digOutAtEnd) { a.digOutAtEnd = false; H.freeGradeBurial(s, a); }
      if (a?.status?.dugOut && a.ownerTurns >= a.status.dugOut.until) a.status.dugOut = null;
      H.Presence?.endShaken(s, H, a);
      if (isBeat(s)) {   // True Super Speed SS4: beat 2 ends without the owner turn's end upkeep
        if (a?.beatNo === 1) { a.beatNo = 0; log(s, { kind: "turn-end", actor: a.id, text: `${a.name} ends the second beat.` }); }
        return roundTail(s);
      }
      if (s.encounterRuntime) H.EncounterRuntime?.inputFinished(s, a);
      totemTurnEnd(s, a);   // ingredient totems: the host's count runs at her turn end (not the turn she woke it)
      ClassRuntime?.magenta?.turnEnd?.(s, a, H);   // Invisible Strings: a string out of sight breaks
      ClassRuntime?.ma?.turnEnd(s, a, log);   // Ma (five concepts M1): a still turn in Still Stance banks 1
      ClassRuntime?.shardback?.turnEnd(s, a, log);   // Shardback F5a: Hard Place, +1 ΦF for a turn ended on ground she made
      // Highland Facade (NA2, neoAndeanPlaza): vowed vantage on height >= 1 with sight to a foe marks +10 AP for the next turn start, once a round.
      if (a && !a.defeated && s.arena?.id === "neoAndeanPlaza" && heightAt(s, a.x, a.y) >= 1 && Vows?.live?.(s, a)?.length && a.highlandFacadeRound !== s.round) {
        const foe = Object.values(s.actors).find((u) => u && !u.defeated && u.side !== a.side && hasSight(s, a.x, a.y, u.x, u.y));
        if (foe && !a.highlandFacade) {
          a.highlandFacade = { round: s.round, due: a.ownerTurns + 1 };
          a.highlandFacadeRound = s.round;
          log(s, { kind: "effect", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name} holds the terrace under a vow: +10 AP next turn (Highland Facade).` });
        }
      }
      // Dry Footing (OR2, overwaterResort): a turn ended on the dry deck beside a standing hut, under a live vow, mends up to 2 (+Dry Shod rank) soul, once a round.
      if (a && !a.defeated && s.arena?.id === "overwaterResort" && !a.waterContact && H.surfaceAt(s, a.x, a.y) === "d" && Vows?.live?.(s, a)?.length
        && a.dryFootingRound !== s.round && s.arena.objects.some((o) => o.hut && o.hp > 0 && Math.max(Math.abs(o.x - a.x), Math.abs(o.y - a.y)) === 1)) {
        a.dryFootingRound = s.round;
        const rank = Math.min(2, a.perkMods?.ranks?.dryShod || 0);
        const gain = H.mendSoul(s, a, 2 + rank, "dryFooting");
        if (gain > 0) (s.dryFootingLog ||= []).push({ actor: a.id, round: s.round, gain });
      }
      ClassRuntime?.mma?.turnEnd(s, a, log, { tileAt: H.tileAt });   // MMA Alternate SA4c2: Home Cage tops the ward by the wall
      ClassRuntime?.eldritch?.turnEnd(s, a, log);   // Eldritch F6: Amber Spine, +1 ΦF per foe ending its turn on her spine
      ClassRuntime?.dancer?.turnEnd?.(s, a, classH());   // Burlesque Dancer BS1: every eye pays her (+1 ΦF, cap 3/round)
      ClassRuntime?.chef?.turnEnd(s, a, log);   // Chef W6: Guest Right heals 2 at the receiver's turn end
      if (s.law?.dispatch?.pending && H.Dispatch) { s.law.dispatch.autoArrived = true; H.Dispatch.arrive(s, H); }   // no UI played the call (sims, headless): the officers still come
      if (a) { a._unspent = a._heldAtEnd ?? a.tempo; a._heldAtEnd = null; }   // W5.3: heat reads banked-first (stall zeroes tempo before this runs)
      if (a && !a.defeated) a.lfMark = a.lf;   // Reconstitution R1: Emergency Regrowth reads the LF at the end of the caster's previous turn (8 lost, 6 under the vow)
      armEstablishedGuard(s, a);
      Performers?.endTurn(s,a);
      Stealth?.endTurn(s,a);
      if (isMonster(a) && !a.defeated) monsterApply(s, a, EM.endOfTurn(a, monsterCtx(s)));
      if (a) H.monsterTurnEnd(s, a);   // infection ticks, bitten monster or not
      H.monsterRelease(s);   // a fully observed ghost departs   // a vampire that ends its turn in the sun burns
      companionTick(s, a);   // a class companion (the Fighting Coach) counts down too
      { const G = typeof module === "object" && module.exports ? require("../guests/guests.js") : globalThis.ConceptCombatGuests; G?.clockEnded?.(s, a, H); }   // Shaman Inspiration (SH4): a guest clock that ends with the guest standing
      H.TitanSlayer?.turnEnd(s, a);   // the Mech says when its next shots are its last
      H.Hires?.turnEnd(s, a);   // a merc's contract and nerve, a mediator's patience
      if (a) H.tenantTurnEnd?.(s, a);   // Exile tenancy: a way left open is logged once (restraint)
      if (a) H.Prophecy?.turnEnd(s, a);   // Prophecy S1: a prophecy on this unit whose turn this was, with no reading true, goes unfulfilled
      if (a) H.fruitTurnEnd?.(s, a);   // Sinkerfruit (Locusfruit): a Ripe eater leaves a memory mark on the tile it ends a turn on
      H.Multitudes.turnEnd(s, a); H.Exposure.turnEnd(s, a);   // Exposure: a turn ended beside his own wall   // Contains Multitudes: an embodiment ends with his last turn of it
      H.FireDance?.turnEnd(s, a);   // Fire Dance D1/D2: keeper sustain / dancer countdown + Inspiration payout
      H.States?.paradoxTurnEnd?.(s, a);   // Paradox FR1a: Contradiction resolves at the end of the holder's own turn
      // Visage (biology): whoever ends their turn within 2 of the face meets its gaze. The gaze itself
      // exempts the fearless, marks dread, and may rout; the Emissary's enraged button stays an action.
      if (!a.defeated && !a.routed) for (const b of Object.values(s.actors)) {
        if (b.defeated || b.id === a.id || b.side === a.side || !hasTrait(b, "visage")) continue;
        if (dist(s, b.x, b.y, a.x, a.y) > 2) continue;
        visageGaze(s, b, [[a.x, a.y]]);
      }
      H.trayTurnEnd(s, a);   // SA4b2 Sample Tray: a turn ended next to an enemy Tofu Yokai binds the next attack
      // Rooted Guard (SA4c3, R-20261201-59/-62): a cactus guard ending its turn tops an adjacent
      // ally's own ward toward 2 Protection (+1, cap 2), leaving a bigger ward alone. The expiry
      // rides the guard's clock (the caster sweep clears guard-owned statuses at the guard's turn
      // start); other flags on the ward are kept, and a second guard never takes over the first's.
      if (!a.defeated && hasTrait(a, "rooted_guard")) for (const b of Object.values(s.actors)) {
        if (!b || b.defeated || b.id === a.id || b.side !== a.side) continue;
        if (dist(s, a.x, a.y, b.x, b.y) > 1) continue;
        const existing = b.status?.ward;
        if (existing && (existing.protection ?? 0) > 2) continue;
        if (existing && existing.owner !== a.id) continue;
        const topped = Math.min(2, (existing?.protection ?? 0) + 1);
        if (existing && existing.protection === topped) continue;
        b.status.ward = { ...(existing || {}), label: "Rooted ward", owner: a.id, protection: topped, expiresAt: a.ownerTurns + 1 };
        log(s, { kind: "effect", actor: a.id, target: b.id, text: `${a.name} roots beside ${b.name}: a ward of ${topped} Protection.` });
      }
      beastTick(s, a);   // C18: a released beast counts down its three turns
      log(s, { kind: "turn-end", actor: a.id, text: `${a.name} ends the turn.` });   // 6. turn-end events/upkeep: none authored in v0.1
      if(a.promise&&presidentRules&&!a.defeated){const outcome=presidentRules.checkPromise(presidentUnits(s).find(u=>u.id===a.id),presidentUnits(s),{...presidentContext(s),round:s.round});if(outcome!=="pending"){const ratified=!!a.office;const r=presidentRules.resolvePromise(presidentUnits(s).find(u=>u.id===a.id),outcome,{ratified});syncPresidentUnit(s,r.actor);if(r.actor.cardBack)H.Cards?.promiseKept(s,a);for(const ev of r.events){if(ev.kind==="breach"){if(ev.damage)hit(s,a,a,null,ev.damage,["The breached promise's escrow penalty is settled."],{label:"Credibility Debt",damageType:"albedo"});log(s,{kind:"promise",actor:a.id,text:`${a.name}'s promise is breached; ${ev.lostStake} ΦF stake is lost.`});}else if(ev.kind==="payout"){for(const t of Object.values(s.actors).filter(u=>u.side===a.side&&!u.defeated&&dist(s,a.x,a.y,u.x,u.y)<=3))t.lf=Math.min(t.maxLF,t.lf+ev.heal);log(s,{kind:"promise",actor:a.id,text:`${a.name}'s promise is fulfilled; nearby allies recover up to ${ev.heal} LF.`});}else log(s,{kind:"promise",actor:a.id,text:ev.kind==="mandate"?`${a.name} earns Mandate for one later authority technique.`:`${a.name} repairs Credibility Debt through a fulfilled promise.`});}if(a.accord&&outcome==="fulfilled"){for(const b of presidentRules.accordBenefit(a))if(s.actors[b.id]&&!s.actors[b.id].defeated)s.actors[b.id].lf=Math.min(s.actors[b.id].maxLF,s.actors[b.id].lf+b.heal);a.accord=null;log(s,{kind:"accord",actor:a.id,text:"The Accord is fulfilled; each bound participant recovers 12 LF."});}}}
      if (a.id === "player" && s.round <= 2) s.mirror.lfLostByRound2 = Math.max(s.mirror.lfLostByRound2 || 0, (s.mirror.initialLF - a.lf) / Math.max(1, s.mirror.initialLF));
      if (Climate && s.weatherState && !a.defeated && !s.film) {   // the set has no weather
        const sky = Climate.sky(s), micro = Climate.microclimate(moduleArena(s.arena), sky);
        const sunRank = Math.min(2, a.perkMods?.ranks?.sunDiscipline || 0), hardy = hasTrait(a, "hardy");   // interaction perks S1b: LH1 Hardy halves heat stress, A09 Sun Discipline takes 1 LF off per rank (R-20261206-25)
        const moonDay = hasTrait(a, "moonBlood") && !H.isNight?.(s);   // TB1: by day, +1 LF whenever the heat reaches it (only a heat sky burns, climate-data.js)
        const heatMul = hardy ? 0.5 : 1;
        const climateEnd = Climate.endOfTurn(a, sky, micro, hardy || sunRank || moonDay ? { mul: heatMul, less: sunRank, names: [...(hardy ? ["Hardy ×0.5, rounded down"] : []), ...(moonDay ? ["Moon Blood: sun's heat +1 LF"] : []), ...(sunRank ? [`Sun Discipline ${sunRank}: −${sunRank} LF`] : [])] } : null);
        if (moonDay && climateEnd.events.length) {   // R-20261213-62: after every other heat modifier
          climateEnd.lfLoss += 1;
          for (const ev of climateEnd.events) ev.text = ev.text.replace(/(?:−\d+ LF|no LF lost)/, `−${climateEnd.lfLoss} LF`);
        }
        for (const ev of climateEnd.events) { log(s, ev); if (climateEnd.lfLoss) hit(s, { id: "weather", name: "Heat stress", side: "wild" }, a, null, climateEnd.lfLoss, [ev.text], { label: "Heat stress", damageType: "nigredo" }); }
      }
      if (!a.defeated && hasTrait(a, "plantKin")) {   // LH3 Plant-Kin: +2 LF at turn end on soil, mulch or a growth patch, capped at max LF
        const tile = H.tileAt(s, a.x, a.y), green = (tile?.tags || []).includes("soil") || !!patchAt(s, a.x, a.y) || H.barrierAt?.(s, a.x, a.y)?.concept === "mulch";
        if (green) { const before = a.lf; a.lf = Math.min(a.maxLF, a.lf + 2); if (a.lf > before) log(s, { kind: "heal", actor: a.id, target: a.id, tiles: [[a.x, a.y]], text: `${a.name} draws ${a.lf - before} LF from the living ground (Plant-Kin).` }); }
      }
      if (a.form?.golden) for (const ally of Object.values(s.actors).filter(u => u.id !== a.id && u.side === a.side && !u.defeated && dist(s, a.x, a.y, u.x, u.y) <= 3)) {
        const before = ally.lf; ally.lf = Math.min(ally.maxLF, ally.lf + (bossRules?.data?.integratedSelf?.radianceHeal ?? 5));   // 5 → 10 (2026-10-17)
        if (ally.lf > before) log(s, { kind: "heal", actor: a.id, target: ally.id, text: `${ally.name} recovers ${ally.lf - before} LF in the Integrated Self's radiance.` });
        const status = ["stun", "entangled", "exposed", "immovable"].find((k) => ally.status[k]);
        if (status) { ally.status[status] = null; log(s, { kind: "heal", actor: a.id, target: ally.id, text: `${ally.name}'s ${status} clears in the golden radiance.` }); }
        else H.Injury?.ease(s, a, ally);
      }
      if (a.form && bossRules) { const form = bossRules.endOfTurnForms(a); Object.assign(a, form.player); if (!("sprite" in form.player)) delete a.sprite; if (!("gun" in form.player)) delete a.gun; if (form.player.form === null) a.form = null; for (const ev of form.events) log(s, ev); }
      for(const e of s.terrainEffects||[])if(e.kind==="rainGarden"&&e.tiles.includes(key(a.x,a.y))&&s.actors[e.owner]?.side===a.side&&s.actors[e.owner]?.ownerTurns<e.expiresAt&&!a.defeated){const before=a.lf;a.lf=Math.min(a.maxLF,a.lf+4);if(a.lf>before)log(s,{kind:"heal",actor:e.owner,target:a.id,tiles:[[a.x,a.y]],text:`${a.name} rests in the Rain Garden and recovers ${a.lf-before} LF.`});}
      for(const e of (s.terrainEffects||[]).filter(e=>e.kind==="star"&&e.owner===a.id&&s.actors[e.owner]?.ownerTurns<e.expiresAt)){const [sx,sy]=e.tiles[0];const struck=Object.values(s.actors).filter(u=>!u.defeated&&u.side!==a.side&&H.dist(s,sx,sy,u.x,u.y)<=1);for(const u of struck)hit(s,a,u,{ability:"starPing",name:"Star ping",concept:"conjunction",delivery:"field",damageType:"albedo"},2,["The charted star pings."],{label:"Star ping"});if(struck.length)log(s,{kind:"effect",actor:a.id,tiles:[[sx,sy]],text:`${a.name}'s charted star at (${sx},${sy}) pings ${struck.map(u=>u.name).join(", ")} for 2.`});}
      const maturePatch = patchAt(s, a.x, a.y);
      if (maturePatch?.stage === 3 && maturePatch.side === a.side && !a.defeated) {
        const before = a.lf; a.lf = Math.min(a.maxLF, a.lf + 5);
        if (a.lf > before) log(s, { kind: "heal", actor: maturePatch.owner, target: a.id, tiles: [[a.x, a.y]], text: `${a.name} recovers ${a.lf - before} LF in the mature Succession patch.` });
        if (a.lf > before && s.actors[maturePatch.owner]) sapAfterHeal(s, s.actors[maturePatch.owner], a, a.lf - before);
      }
      if (a.summon && !a.summon.untimed && summonRules) {
        const frozen = dreamSpaceRules && !dreamSpaceRules.summonTurnTicks(dreamSpaceRules.contains(s.dreamSpace, a.x, a.y) ? s.dreamSpace : null);
        const extra = OG()?.extraTicks(s.arena.objects, a.x, a.y) || 0;
        const ticks = (frozen ? 0 : 1) + extra;
        if (frozen && !extra) log(s, { kind: "summon", actor: a.id, text: `${a.name}'s stay is suspended while the Dream Space holds.` });
        if (extra) log(s, { kind: "summon", actor: a.id, text: `${a.name}'s ${OG().COPY.thin}.` });
        for (let i = 0; i < ticks && !a.defeated; i++) {
          const r = summonRules.afterOwnTurn(a); Object.assign(a, r.actor);
          if (r.expired) { a.defeated = true; if (a.summon?.pact && s.pactActive?.line === a.summon.pact.line) { (s.pactCodes ||= []).push({ type: "pactEnded", line: a.summon.pact.line, how: "expired" }); s.pactActive = null; } log(s, { kind: "summon", actor: a.id, text: `${a.name} returns to the palace.` }); Spirit()?.onExit?.(s, a, H); break; }
        }
      }
      if (a.awakened && !a.defeated) {   // Tsukumogami: four of its own turns, then it settles back
        a.awakened.roundsLeft -= 1;
        if (a.awakened.roundsLeft <= 0) H.settleTsukumogami(s, a);
        if (a.defeated && a.settledBack) Spirit()?.onExit?.(s, a, H);   // SP-05: settling back is a quiet exit
      }
      EnemySummons?.afterOwnTurn(s, a, H);
      if (a.defeated && a.summonBinding?.expired) Spirit()?.onExit?.(s, a, H);   // SP-05: a group summon's stay ending is a quiet exit
      roundTail(s);
    }
    // The end of every slot, an owner turn or a second beat: the round's environment step, the outcome, the next slot.
    function roundTail(s) {
      if (!s.film) H.termsLeave(s);
      // The round's environment step runs after the last unit still standing in the order, not only after the last slot:
      // advance() skips defeated units, so when the unit in the last slot was down (or had not arrived yet) the step
      // never ran again and wild animals, fire and floods froze for the rest of the battle (seed 303, 2026-10-11).
      if (!s.film && !s.roundEnvironmentProcessed && !s.order.slice(s.turnIndex + 1).some((id) => s.actors[id] && !s.actors[id].defeated)) {
        s.roundEnvironmentProcessed = true;
        if (ClassRuntime?.roundEnd) ClassRuntime.roundEnd(s, classH());   // round-end releases (Unchained)
        H.States?.roundEnd(s);   // States: round clocks
        for (const u of Object.values(s.actors)) {
          const st = u?.status?.stance;
          if (!u || u.defeated || !st || st.sinceRound == null || st.deed3Logged) continue;
          if (s.round - st.sinceRound >= 2) {
            st.deed3Logged = true;
            log(s, { kind: "deed", deed: "stanceHold3", actor: u.id, text: `${u.name} holds ${st.label} for three straight rounds.` });
          }
        }
        H.FireDance?.roundEnd(s);   // Fire Dance D2: Lava heat +1 per full round, cap 3
        if (s.vignette && s.vignette.lastObjectiveRound < s.round) {
          s.vignette.lastObjectiveRound = s.round;
          const objective = s.vignette.objective, boss = s.actors[`boss-${s.vignette.branch}`];
          const prop = s.arena.objects.find(o => o.vignetteObjective);
          const progress = boss && !boss.defeated && (!prop || prop.hp > 0);
          if (progress) s.vignette.objectiveProgress++;
          log(s, { kind: "objective", actor: boss?.id, text: progress ? `${objective.label}: ${s.vignette.objectiveProgress}/${objective.turns} rounds.` : `${objective.label} is interrupted; its pressure does not advance.` });
        }
        H.RivalAims?.roundEnd?.(s, H);
        H.RivalAims?.designBuildStep?.(s, H);   // DB2: the topping-out clock ticks here, beside the other rival aims
        runWildEnvironment(s);
        resolveDreamRound(s);
        resolveRandomDreamRift(s);
        resolveFeatherRift(s);   // boss Frogan's Featherfall Rift: one creature a round (true-forms.js; IR4)
        resolveDreamAppearances(s);
        const claim = s.modeSetup && !s.outcome && H.modeRules?.roundEnd?.(s.modeSetup, { round: s.round, units: Object.values(s.actors), rules: s.rules });   // after the round's own steps, which can move or fell a duelist: The Last Bell
        if (claim) log(s, { kind: "objective", actor: claim.actor, text: claim.text });
      }
      checkDreamCollapse(s);
      checkOutcome(s);
      if (s.film && Director && !s.outcome) {   // the duel resolves the film; collapse restores the outside battle for a real outcome check
        const room = s.film.kind === "banquet" ? Banquet() : s.film.kind === "cardDuel" ? CardGame() : Director;   // each room kind resolves and collapses itself
        const r = room.resolveCheck(s);
        if (r) room.collapse(s, H, r);
        checkOutcome(s);
      }
      if (s.outcome) return;
      advance(s);
    }
    function armDrilledPucks(s, units) {   // Orgonite reactions S1: one puck on each drilled unit's own actor, at battle start (engine.js create) and through the law's door (law/roster.js send)
      const O = OG(); if (O) O.armDrilled(s, units);
    }

    function revealDreamSummons(s) {
      if(!summonRules?.revealTrueForm || !s.dreamSpace) return;
      for(const actor of Object.values(s.actors)) {
        if(!actor.summon || !dreamSpaceRules.contains(s.dreamSpace,actor.x,actor.y)) continue;
        if(OG()?.inField(s.arena.objects,actor.x,actor.y)) continue;   // Orgonite reactions S1: no reveal inside a live tower field; it reveals once out (or the tower falls)
        if(!s.dreamSpace.summons.includes(actor.id)) s.dreamSpace.summons.push(actor.id);
        const result=summonRules.revealTrueForm(actor);
        if(result.changed) { Object.assign(actor,result.actor);applyRevealEffect(s,actor);applyTrueFormReveal(s,actor);log(s,{kind:"summonTrueForm",actor:actor.id,text:result.text,why:["Revealed once; remains until this summon disappears. Current LF keeps its previous percentage."]}); }
      }
    }

    function applyRevealEffect(s,actor) {
      const def=summonRules.data.summons[actor.summon.key];
      const effect=actor.summon.maxForm ? def?.maxForm?.revealEffect : def?.trueForm?.revealEffect;
      if(!effect) return;
      const enemies=Object.values(s.actors).filter(u=>!u.defeated && u.lf>0 && u.side!==actor.side && !H.Tourist?.is(u) && !H.Pip?.is(u) && H.astralSameRegion(s,actor.x,actor.y,u.x,u.y));   // reveal fields do not cross to the astral plane (or back)
      if(effect.kind==="dazzle") for(const enemy of enemies) {
        const success=seededChance(`${s.seed}:${actor.id}:${actor.summon.owner}:${s.round}:dazzle:${enemy.id}`)<effect.chance;
        if(success) enemy.dazzleApLoss=Math.max(enemy.dazzleApLoss || 0,effect.fraction);
        log(s,{kind:"dazzle",actor:actor.id,target:enemy.id,text:success ? `${actor.name}'s beauty dazzles ${enemy.name}: −25% AP next turn.` : `${enemy.name} resists Mitsuko's Dazzle.`,why:["40% chance per enemy, once on reveal."]});
      }
      if(effect.kind==="arrows") for(const enemy of enemies) hit(s,actor,enemy,{name:"Rain of Arrows",concept:"sightline",delivery:"field",damageType:"nigredo"},effect.potency,[`${actor.summon.maxForm?"MAX":"True-form"} reveal: ${effect.potency} base LF damage to every enemy on the field.`],{revealField:true});
      if(effect.kind==="bombardment") for(const enemy of enemies) hit(s,actor,enemy,{name:"Opening Bombardment",concept:"threshold",delivery:"field",damageType:"citrinitas"},effect.potency,[`MAX reveal: ${effect.potency} base LF damage to every enemy on the field.`],{revealField:true});
      if(effect.kind==="petalWard") {   // Mitsuko MAX (MX1): a petal ward on every living ally but herself
        const allies=Object.values(s.actors).filter(u=>!u.defeated && u.lf>0 && u.side===actor.side && u.id!==actor.id && H.astralSameRegion(s,actor.x,actor.y,u.x,u.y));
        H.applyTrueFormEffects(s,actor,allies.map(u=>({kind:"ward",target:u.id,protection:effect.protection,turns:effect.turns})),{id:"petalWard",name:"Petal Ward"},"MAX");
      }
      if(effect.kind==="fullCourtPress") {
        for(const ally of Object.values(s.actors).filter(u=>!u.defeated && u.side===actor.side)) ally.fullCourtPress={source:actor.id};
        log(s,{kind:"fullCourtPress",actor:actor.id,text:"Full Court Press: every living ally receives one free relocation to any open map tile. Movement vows still apply."});
      }
      if(effect.kind==="psychology" && insightRules) {
        const owner=s.actors[actor.summon.owner];
        const subjects=s.insight.knowledge[owner.id] ||= {};
        for(const enemy of enemies) {
          const deck=s.insight.decks[enemy.id];if(!deck)continue;
          const know=subjects[enemy.id] ||= insightRules.spawnKnowledge(deck);
          const hidden=deck.cards.filter(c=>!know.revealed.includes(c.id) && ["trait","desire","fear","belief","tell","state","contradiction","realization"].includes(c.kind));
          const card=hidden.find(c=>c.kind==="trait") || hidden[0];
          if(card){know.revealed.push(card.id);s.insight.cognitive=insightRules.recordNotice(s.insight.cognitive || insightRules.emptyCognitive(),enemy.id,card);}
          log(s,{kind:"insight",actor:actor.id,target:enemy.id,text:card ? `The Guardian reveals ${enemy.name}: ${card.text}` : `${enemy.name} has no hidden psychological aspects left to reveal.`});
        }
      }
    }

    return { beginRound, rollOrder, rollIn, standAfter, patchAt, createSuccessionPatch, setPatchStage, advanceSuccessionRound, disturbSuccession, turnIncome, startTurn, continueTurnStart,
      refreshEncounterRuntimeInput, summonSnapshot, applySummonUltimateEffects, expire, endTurn, revealDreamSummons, applyRevealEffect, armDrilledPucks };
  })();
});
