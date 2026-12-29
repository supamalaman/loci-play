"use strict";
// Damage and interactions: hit() and what it triggers.
// A part of the Concept Combat engine, split out of engine.js on 2026-10-11 (tools/split-engine.mjs). It is not a
// module in its own right: engine.js installs it with the host object H (everything the engine closure has in
// scope) and it hands back the functions it defines. Function bodies are exactly as they were in engine.js.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).damage = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { Auras, EmergentIdeas, Bonds, C, ClassRuntime, Climate, DIRS, EM, GraphLive, Parley, Performers, Postures, ab, activeTerrainEffect, actorAt, addStun,
      applyPoison, auraH, barrierAt, bossRules, chanted, chargeUltimate, checkOutcome, classH, compositionEdge, conceptName, dreamCanReach, accountItems, pickupRules,
      dreamSpaceRules, eatMushroom, edgeUsed, endRitual, endRite, fearCheck, footprint, heightAt, heroFell, inside, isMonster, key, log, monsterCtx,
      presidentContext, presidentRules, presidentUnits, recordMirrorEvent, refreshDrowning, saveWildWorld, springTraps, structures, summonRules,
      syncPickup, tileAt, tryDeathDoor, Vows, vegetation, wildRules, wildSnapshot } = H;
    // Holy (docs/holy.md): the fell are dream creatures, summons, the undead and demons by name (Mala 2026-11-02: Ravana and his Lanka court count, Mandodari too; his summoned horde already does) (a short anchored list, not the belief module's loose mythic regex).
    const OG = () => (typeof module === "object" && module.exports ? (() => { try { return require("../orgonite/orgonite.js"); } catch { return null; } })() : globalThis.ConceptCombatOrgonite) || null;
    const AB = () => (typeof module === "object" && module.exports ? (() => { try { return require("../animated-body/animated-body.js"); } catch { return null; } })() : globalThis.ConceptCombatAnimatedBody) || null;   // Animated Body AB1a (R-20261122-44)
    const INS_JI1 = () => (typeof module === "object" && module.exports ? (() => { try { return require("../workshop/instruments.js"); } catch { return null; } })() : globalThis.ConceptCombatWorkshopInstruments) || null;   // Resonant Heirlooms JI1
    const abDeps = () => ({ hasTrait: H.hasTrait, crewOf: H.Factions?.crewOf, orgonite: OG(), dreamSpace: dreamSpaceRules });
    const FELL = /\b(vampire|mummy|skeleton|ghost|zombie|demon|wraith|lich|revenant|wight|ghoul|rakshasa|ravana|kumbhakarna|indrajit|surpanakha|mandodari)s?\b/i;
    const isFell = (t) => !!(t.dream || t.summoned || t.summon || t.ai === "dream" || t.ai === "summon" || FELL.test(`${t.character || ""} ${t.name || ""} ${t.monster || ""}`));
    // defined by parts installed after this one: reached through H when called
    const moduleArena = (...args) => H.moduleArena(...args);
    const preview = (...args) => H.preview(...args);
    const target = (...args) => H.target(...args);

    // Soul is a hidden bar beside life force. Its public tier affects outgoing potency, AP,
    // ΦF regeneration and movement. Strike reach stays intact.
    function soulFrac(a) {
      if (!a || a.maxSoul == null || a.maxSoul <= 0 || a.soul == null || a.soul >= a.maxSoul) return 1;
      return Math.max(0, a.soul) / a.maxSoul;
    }
    // Soul bands (gemini-soul-damage-astral-rework-spec SA1, trial values, R-20261205-48): three named tiers
    // replace the floorless linear scaling. soulFrac stays exported for the sites the spec leaves linear.
    function soulBand(a) {
      const frac = soulFrac(a);
      if (frac <= 0) return { band: "husk", potencyMul: 0, apCut: 0, pfCut: 0, moveCut: 0 };
      if (frac < 0.34) return { band: "hollowing", potencyMul: 0.70, apCut: 10, pfCut: 1, moveCut: 1 };
      if (frac <= 0.66) return { band: "frayed", potencyMul: 0.85, apCut: 5, pfCut: 0, moveCut: 0 };
      return { band: "steady", potencyMul: 1.0, apCut: 0, pfCut: 0, moveCut: 0 };
    }
    // SF table (astral SPEC §0): kind base + best belief delta. Pure: safe to call at every spawn site.
    function soulMaxFor(rules, soulKind, character, traits) {
      const t = rules?.soul;
      if (!t) return null;
      const kind = soulKind || (character && t.byCharacter?.[character]) || "default";
      const base = t.kinds?.[kind] ?? t.max ?? 30;
      let best = 0;
      for (const tr of traits || []) {
        const id = typeof tr === "string" ? tr : tr?.id;
        if (id && t.belief?.[id] != null) best = Math.max(best, t.belief[id]);
      }
      return base + best;
    }
    function ensureSoul(s, a) {
      if (!a || a.maxSoul != null || !s.rules.soul) return;
      a.maxSoul = soulMaxFor(s.rules, a.soulKind, a.character, a.traits);
      if (a.soul == null) a.soul = a.maxSoul;
    }
    // Spiritual renewal. Mends soul up to maxSoul; husks and projected (soulless) bodies gain 0, and 0 gain logs nothing.
    function mendSoul(s, a, n, line) {
      ensureSoul(s, a);
      if (!a || a.maxSoul == null || a.husk || a.soulless) return 0;
      const gain = Math.min(Math.max(0, roundFn(s)(n)), a.maxSoul - a.soul);
      if (gain <= 0) return 0;
      a.soul += gain;
      const text = typeof line === "function" ? line(gain, a)
        : line === "dryFooting" ? `${a.name} stands dry under a vow and mends ${gain} soul (${a.soul}/${a.maxSoul}) (Dry Footing).`
        : (line || `${a.name} mends ${gain} soul (${a.soul}/${a.maxSoul}).`);
      log(s, { kind: "ritual", actor: a.id, target: a.id, tiles: [[a.x, a.y]], spiritual: true, amount: gain, text, why: ["Spiritual renewal mends the soul toward its starting strength."] });
      return gain;
    }
    // Spiritual damage. A strike at a projection calls this instead of hit(), so the body keeps its life force.
    // SA1 mitigation (R-20261205-48, trial values): high Willpower ×0.80, an active Guard ×0.50, then Ward
    // absorbs 1:1 before the soul is reduced. The attacker's thinning soul scales by band, not linearly.
    function woundSoul(s, src, tgt, potency) {
      ensureSoul(s, src); ensureSoul(s, tgt);
      if (!tgt || tgt.maxSoul == null) return 0;
      const why = ["Spiritual damage wounds the soul, not the body. As the soul thins, potency, action points, phi-energy and movement all weaken."];
      let dealt = potency;
      const band = soulBand(src);
      if (band.potencyMul < 1) { dealt *= band.potencyMul; why.push(`A ${band.band} soul weakens the blow (×${band.potencyMul.toFixed(2)}).`); }
      if ((tgt.willpower || 0) >= Math.ceil((tgt.maxWillpower || 10) * 0.5)) { dealt *= 0.80; why.push(`${tgt.name}'s willpower resists the soul blow (×0.80).`); }
      if (tgt.status?.guard?.expiresAt > tgt.ownerTurns) { dealt *= 0.50; why.push(`${tgt.name} is guarding: the soul blow lands ×0.50.`); }
      dealt = Math.max(0, roundFn(s)(dealt));
      if (tgt.status?.ward?.protection > 0 && dealt > 0) {
        const absorbed = Math.min(tgt.status.ward.protection, dealt);
        tgt.status.ward.protection -= absorbed; dealt -= absorbed;
        why.push(`${tgt.name}'s ward absorbs ${absorbed} soul (${tgt.status.ward.protection} protection left).`);
        if (tgt.status.ward.protection <= 0) { tgt.status.ward = null; why.push("The ward breaks."); }
      }
      const before = tgt.soul;
      tgt.soul = Math.max(0, before - dealt);
      const lost = before - tgt.soul;
      log(s, { kind: "ritual", actor: src?.id || null, target: tgt.id, tiles: [[tgt.x, tgt.y]], spiritual: true, amount: lost, text: `${src?.name || "The blow"} strikes ${tgt.name} on the soul for ${lost} soul (${tgt.soul}/${tgt.maxSoul}).`, why });
      if (tgt.soul <= 0 && (tgt.soulOf || tgt.mirrorOf)) {   // SY0: on the plane there is no body to leave empty, so a drained soul or mirror falls as it would at 0 LF (astralDeathLink sends it home shaken)
        if (tgt.defeated) return lost;
        tgt.lf = 0; hit(s, src, tgt, null, 0, [`${tgt.name} has no soul left.`], { label: "Drained soul", bleedOut: true });
        if (!tgt.defeated) tgt.soul = 1;   // something kept it standing at the last: it keeps a thread
        return lost;
      }
      if (tgt.soul <= 0 && !tgt.husk) {
        tgt.husk = true; tgt.tempo = 0;
        log(s, { kind: "ritual", actor: tgt.id, text: `${tgt.name} is an empty husk. The body remains, and nothing is left to fight with.`, why: ["Soul at 0. Not a kill: the body still has its life force, and it does not hold the battle open."] });
        checkOutcome(s);
      }
      return lost;
    }
    // ── damage + interactions ──────────────────────────────────────────────
    // Concentration (Mala, 2026-10-17). Any LF lost makes a focused unit (ritual, held tones, dream) roll to hold, one roll per blow: enemy hits,
    // friendly fire, falls, terrain hazards, traps, poison ticks, Shared Burden splits. Hold chance K / (K + LF lost)
    // (content.js rules.concentration). A ritual channeler rolls at any LF; a dreamer only at or below the dream's
    // collapse line. A failed ritual roll breaks the chant; a failed dream roll marks the dream, and checkDreamCollapse
    // closes it after the action. A fully warded hit loses no LF and does not roll; LF paid as a cost is not a blow.
    // Loot v1 (Mala, 2026-10-18): fallen fighters and dream monsters drop battle consumables. Tables are tunables, not canon.
    const LOOT_TABLES = {
      fighter: { chance: 0.35, items: ["bandage", "electrolytes", "trailMix", "smokeCandle", "surveyFlag", "sandbag"] },
      dream: { chance: 0.35, items: ["electrolytes", "trailMix", "bandage", "surveyFlag"] },
      tofu: { chance: 1.0, items: ["tofu"] },   // builder's pick: the guaranteed drop and its 1.0 rate (a "Should drop Tofu" direction is in no record a reviewer can read; Mala has not confirmed it)
    };
    function lootDrop(s, src, tgt) {
      if (!tgt.character || tgt.toy || tgt.knockedOut || tgt.boss || tgt.summon || tgt.beast || tgt.communed || tgt.companion) return;
      if (tgt.side !== "player" && tgt.side !== "enemy") return;
      const table = LOOT_TABLES[C.characters[tgt.character]?.lootTable] || (tgt.dream ? LOOT_TABLES.dream : LOOT_TABLES.fighter);
      s.lootN = (s.lootN || 0) + 1;
      if (H.seededChance(`${s.seed}:loot:${s.lootN}`) >= table.chance) return;
      const item = table.items[Math.floor(H.seededChance(`${s.seed}:loot-item:${s.lootN}`) * table.items.length)];
      const name = pickupRules?.sources?.[item]?.name || accountItems?.consumables?.[item]?.name || item;
      const killer = src && !src.defeated && Array.isArray(src.inventory) ? src : null;
      if (killer && killer.inventory.length < (killer.inventoryCapacity ?? 2)) {
        killer.inventory.push(item);
        log(s, { kind: "loot", actor: killer.id, target: tgt.id, item, tiles: [[tgt.x, tgt.y]], text: `${killer.name} takes ${name} from ${tgt.name}.` });
      } else {
        (s.arena.pickups ||= []).push({ id: `loot${++s.seq}`, item, x: tgt.x, y: tgt.y });
        log(s, { kind: "loot", actor: src?.id || null, target: tgt.id, item, tiles: [[tgt.x, tgt.y]], text: `${name} spills from ${tgt.name} at (${tgt.x},${tgt.y}).` });
      }
    }
    // Gold fragments (SPEC muse-fragments, locked decisions 13-14): the pool bleeds one charm
    // per round at 25+ pool damage, 3 per battle, strict d6 table. The s.fragments ledger rides the
    // battle result into finishBattle (auto-loot: no pickup action, the gold comes home).
    function shedFragment(s, tgt, absorbed) {
      const D = bossRules?.data?.integratedSelf?.drops;
      if (!D || !(absorbed > 0) || s.preview) return;
      const f = tgt.form; if (!f?.golden) return;
      if (f.fragRound !== s.round) { f.fragRound = s.round; f.fragTaken = 0; }
      f.fragTaken += absorbed;
      if (f.fragTaken < (D.perRoundTaken ?? 25) || f.fragDroppedRound === s.round || (f.fragDrops || 0) >= (D.perBattle ?? 3)) return;
      const n = (f.fragDrops || 0) + 1; f.fragDrops = n; f.fragDroppedRound = s.round;
      const id = D.table[Math.floor(H.seededChance(`${s.seed}:frag:${s.round}:${n}`) * D.table.length)];
      (s.fragments ||= []).push(id);
      const nm = accountItems?.equipment?.[id]?.name || id;
      log(s, { kind: "loot", actor: tgt.id, item: id, tiles: [[tgt.x, tgt.y]], text: `${tgt.name}'s gold sheds a fragment: ${nm}.` });
    }
    // Pure mechanics query: no rolls, counters, logging, or mutation. AI supplies only known traits.
    function concentrationProfile(s, tgt, lost, opts = {}) {
      const traits = opts.traits ?? tgt?.traits ?? [];
      const ids = traits.map(t => typeof t === "string" ? t : t?.id);
      const kMul = ids.reduce((m, id) => m * (H.insightRules?.data?.traits?.[id]?.kMul ?? 1), 1);
      const K = (s.rules.concentration?.k ?? 10) * kMul;
      const lf = opts.afterLF ?? tgt?.lf ?? 0, channels = [];
      if (tgt?.contractActive?.contract.active.concentration) channels.push("contract");
      if (H.Rites.capture(tgt)) channels.push("ritual");
      if (tgt?.rite) channels.push("rite");
      if (tgt?.status?.heldTones) channels.push("tones");
      if (INS_JI1()?.holding?.(s, tgt)) channels.push("song");   // Heirlooms II HW1: a prepared song (Tune charge or Guqin memory)
      if ((tgt?.soulOf || tgt?.soulId) && (opts.afterLF ?? tgt?.lf ?? 0) > 0) channels.push("astral");
      const field = s.dreamSpace;
      if (field?.owner === tgt?.id && !field.concentrationBroken && lf > 0 && lf <=
        (ids.includes("perfectConcentration") ? s.rules.concentration?.perfect?.dreamLine ?? 0.25 : dreamSpaceRules?.rules.collapseIfCasterBelow ?? 0.5) * (tgt.maxLF || 100)) channels.push("dream");
      const crafted = field?.owner === tgt?.id && !field.concentrationBroken && lf > 0 && !!dreamSpaceRules?.lucidHeld?.(field);   // Lucid Dreaming LD1: a crafted dream rolls on every hit that costs LF, on its own steadier K
      if (crafted && !channels.includes("dream")) channels.push("dream");
      const dreamK = crafted ? dreamSpaceRules.lucidRules.k * kMul : K;
      return { K, kMul, dreamK, dreamHoldChance: lost > 0 ? dreamK / (dreamK + lost) : 1, holdChance: lost > 0 ? K / (K + lost) : 1, breakChance: lost > 0 ? lost / (K + lost) : 0, channels };
    }
    function concentrationCheck(s, tgt, lost) {
      if (!tgt || !(lost > 0)) return;
      if (tgt.dance) H.FireDance?.onDamage(s, tgt);   // Fire Dance D1/D2: Flame any-hit break; Lava centre-hit break (even in preview)
      if (s.preview) return;
      // RT4: the shared post-loss hook also sees a split hit, poison, coil, traps and bleeding.
      if (s.tandemSigils) summonRules.Trial.afterHarm(s, tgt, log);
      const profile = concentrationProfile(s, tgt, lost);
      const { K, kMul, holdChance: p } = profile;
      const roll = (what, chance = p) => {
        s.concentrationN = (s.concentrationN || 0) + 1;
        return { p: chance, hold: H.seededChance(`${s.seed}:concentrate:${what}:${tgt.id}:${s.round}:${s.concentrationN}`) < chance };
      };
      const why = (chance = p, k = K) => [`Concentration holds ${Math.round(chance * 100)}% of the time against a ${lost} LF hit (${+k.toFixed(2)} / (${+k.toFixed(2)} + ${lost}))${kMul !== 1 ? `; traits scale focus ×${+kMul.toFixed(2)}` : ""}.`];
      if(tgt.contractActive?.contract.active.concentration){const r=roll("contract");if(!r.hold)H.Contracts.end(s,tgt,"concentration broken by damage");}
      const capture = H.Rites.capture(tgt);
      if (capture) {
        const visitor = !!capture.visitor, r = roll("ritual");
        if (r.hold) log(s, { kind: "ritual", actor: tgt.id, tiles: [[tgt.x, tgt.y]], text: `${tgt.name} keeps the ${visitor ? "retrieval chant" : "capture ritual"} going through the blow (concentration).`, why: why() });
        else endRitual(s, tgt, "broken");
      }
      if (tgt.rite && !tgt.rite.steady) {   // Rites (Muse-2): banked steps roll concentration like a chant; a failed roll loses them all. A steady rite (a self-sacrifice) does not roll: the lover already paid the holding.
        const r = roll("rite");
        if (r.hold) log(s, { kind: "ritual", actor: tgt.id, tiles: [[tgt.x, tgt.y]], text: `${tgt.name} keeps the rite going through the blow (concentration).`, why: why() });
        else endRite(s, tgt, "broken");
      }
      if (tgt.status?.heldTones) {   // Solfeggio: held tones roll like a chant (Mala, 2026-10-17); a failed roll loses every verse
        const r = roll("tones");
        if (r.hold) log(s, { kind: "effect", actor: tgt.id, target: tgt.id, text: `${tgt.name} keeps the held tones through the blow (concentration).`, why: why() });
        else { tgt.status.heldTones = null; log(s, { kind: "effect", actor: tgt.id, target: tgt.id, text: `${tgt.name}'s held tones break under the blow.`, why: ["The verses are lost; Hold the Tone starts the bank again.", ...why()] }); }
      }
      const song = INS_JI1()?.holding?.(s, tgt);
      if (song && tgt.lf > 0) {   // Heirlooms II HW1 (a killing blow ends the performer, not the song roll) (R-20261202-59): a prepared song rolls like held tones; one shared notice for every instrument
        const r = roll("song");
        if (r.hold) log(s, { kind: "effect", actor: tgt.id, target: tgt.id, text: `${tgt.name} keeps playing through the blow (concentration).`, why: why() });
        else { INS_JI1().clearSource(s, song); log(s, { kind: "effect", actor: tgt.id, target: tgt.id, text: "The music stops.", why: [`${tgt.name}'s song breaks under the blow: the prepared charge and any held memory are lost.`, ...why()] }); }
      }
      // Astral form requires concentration (Mala, 2026-10-24): a non-lethal hit on the soul, or any
      // LF hit on the body it left behind, rolls the soul's focus. Fail → forced snap-back. Lethal hits skip
      // the roll (soul at 0 is the death-link, not a lapse). Fully warded hits never reach this function.
      if (tgt.lf > 0 && (tgt.soulOf || tgt.soulId)) {
        const soul = tgt.soulOf ? tgt : s.actors[tgt.soulId];
        if (soul && !soul.defeated) {
          const sp = concentrationProfile(s, soul, lost);
          s.concentrationN = (s.concentrationN || 0) + 1;
          const hold = H.seededChance(`${s.seed}:concentrate:astral:${soul.id}:${s.round}:${s.concentrationN}`) < sp.holdChance;
          const swhy = [`Concentration holds ${Math.round(sp.holdChance * 100)}% of the time against a ${lost} LF hit (${+sp.K.toFixed(2)} / (${+sp.K.toFixed(2)} + ${lost})).`];
          if (hold) log(s, { kind: "astral", actor: soul.id, tiles: [[soul.x, soul.y]], text: `${soul.name} holds its form through the blow (concentration).`, why: swhy });
          else H.returnSoul(s, soul, "snap");
        }
      }
      const field = s.dreamSpace;
      if (profile.channels.includes("dream")) {
        const dk = profile.dreamK, r = roll("dream", profile.dreamHoldChance);
        if (r.hold) log(s, { kind: "dreamSpace", actor: tgt.id, text: `${tgt.name} holds the dream together through the blow (concentration).`, why: why(profile.dreamHoldChance, dk) });
        else { s.dreamSpace = { ...field, concentrationBroken: true }; log(s, { kind: "dreamSpace", actor: tgt.id, text: `The blow breaks ${tgt.name}'s concentration.`, why: why(profile.dreamHoldChance, dk) }); }
      }
    }
    // Firing from cover (Mala's loop 1a1459c53e0, 2026-10-17): the partial cover a shooter stands directly behind, on the
    // first tile toward (tx, ty): a berm, rubble, a hedge, a folded panel facing the target. 0 when there is none, when
    // the target is adjacent, or when the cover is whole (a whole wall stops the shot anyway).
    function shooterCover(s, a, tx, ty) {
      if (!a || (Math.abs(a.x - tx) <= 1 && Math.abs(a.y - ty) <= 1)) return 0;
      const step = H.line(a.x, a.y, tx, ty)[1]; if (!step) return 0;
      const [x, y] = step, b = barrierAt(s, x, y), o = s.arena.objects?.find((u) => u.x === x && u.y === y);
      if (actorAt(s, x, y)) return 0;
      const faced = !b?.foldFacing || (Math.sign(tx - x) === b.foldFacing[0] && Math.sign(ty - y) === b.foldFacing[1]);
      const f = Math.max(o ? o.cover || 0 : tileAt(s, x, y).cover || 0, faced ? b?.coverFraction || 0 : 0);
      return f > 0 && f < 1 ? f : 0;
    }
    const roundFn = (s) => (s.rules.rounding === "floor" ? Math.floor : s.rules.rounding === "ceil" ? Math.ceil : Math.round);
    const shieldCovers = (tgt, src) => {
      const face = tgt?.status?.shieldFace;
      if (!face || !src || (face.until != null && face.until < tgt.ownerTurns)) return false;
      const [dx, dy] = face.dir || [];
      return (dx && Math.sign(src.x - tgt.x) === dx) || (dy && Math.sign(src.y - tgt.y) === dy);
    };
    // Step Between as a reaction (Mala, 2026-10-13; it was always written as one, kits-data.js timing "reaction", but was
    // wired as a turn action). A unit that holds Step Between, with its reaction left and above a quarter of its Life
    // Force, takes a hit meant for an ally standing next to it. Fields and blasts (radius, plus, cone, the whole board)
    // have no route to step into. Spends the reaction (one a round); nothing else. Escort Screen is still the free one.
    function stepBetweenReaction(s, src, tgt, inst) {
      if (!src || !tgt || !inst || src.side === tgt.side || tgt.wild) return tgt;
      if (inst.delivery === "field" || ["radius", "plus", "board", "cone"].includes(inst.area?.shape)) return tgt;   // a shot down a line is one hit on one body; a blast is not
      for (const g of Object.values(s.actors)) {
        if (!g || g.defeated || g.notArrived || g.routed || g.id === tgt.id || g.id === src.id || g.side !== tgt.side) continue;
        if ((g.reaction || 0) < 1 || (s.rules.rangeMetric === "chebyshev" ? Math.max(Math.abs(g.x - tgt.x), Math.abs(g.y - tgt.y)) : Math.abs(g.x - tgt.x) + Math.abs(g.y - tgt.y)) !== 1 ||   // adjacent, by the battle's own metric
        g.lf <= g.maxLF * 0.25) continue;
        if (!(g.kit || []).includes("stepBetween") && !ClassRuntime?.builds?.[g.character]?.kit?.includes("stepBetween")) continue;
        g.reaction -= 1;
        log(s, { kind: "effect", actor: g.id, target: tgt.id, reaction: "stepBetween", text: `${g.name} steps between: the hit meant for ${tgt.name} lands on ${g.name}.`, why: ["Step Between is a reaction: an ally next to you, one hit a round.", "Redirecting a consequence doesn't erase it."] });
        return g;
      }
      return tgt;
    }
    // AGI Takeoff Clock (spec ~/loci/docs/agi-takeoff-spec.md). Parts can't share code without
    // engine.js, so the tiny ledger helpers are duplicated in actions.js (witness), turns.js
    // (transcendence tick) and hover.js (ledger display): keep them in sync.
    const isTakeoffUnit = (u) => !!u && u.character === "agi";
    const takeoffOf = (u) => (u.takeoff ||= { exp: {}, immune: [], sightings: 0, transcended: 0, completed: 0, taught: 0, paced: false });
    const takeoffMult = (exp, key) => exp >= 5 ? (key === "strike" ? 0.2 : 0) : exp === 0 ? (key === "deception" ? 1.5 : 1) : exp <= 2 ? 0.6 : 0.35;
    const takeoffBonus = (u) => (u.ownerTurns || 0) * (u.takeoff?.completed ? 2 : 1);
    const takeoffConceptOf = (inst) => {
      const id = inst?.ability;
      if (id && id !== "strike") { const c = C.abilities?.[id]?.concepts?.[0]; if (typeof c === "string") return c.toLowerCase(); }
      if (typeof inst?.concept === "string") return inst.concept.toLowerCase();
      return "strike";
    };
    function findOpp(source, target, type, delivery, opKind) {
      return C.opposition.find((e) => e.status === "known" && e.source === source && (e.target === target || e.target === "*") && e.type === type
        && (!delivery || e.conditions.some((c) => c.includes(delivery))) && (!opKind || e.op.kind === opKind)) || null;
    }
    // Summon pacts: the one leave-path helper. Every defeat site calls it for the fallen: a pact summon going
    // down ends the call (downed, no standing); the caller going down sends a live call home first (callerDown).
    // Safe to call for any unit: it no-ops without an active call, and each end pushes exactly one code.
    function pactLeave(s, u) {
      const call = s.pactActive;
      if (!call || !u) return;
      if (u.summon?.pact && call.line === u.summon.pact.line) {
        s.pactActive = null;
        (s.pactCodes ||= []).push({ type: "pactEnded", line: call.line, how: "downed" });
      } else if (call.owner === u.id) {
        const ps = s.actors[call.summonId];
        s.pactActive = null;
        if (ps && !ps.defeated) { ps.defeated = true; log(s, { kind: "summon", actor: ps.id, text: `${ps.name} goes home: its caller fell.` }); }
        (s.pactCodes ||= []).push({ type: "pactEnded", line: call.line, how: "callerDown" });
      }
    }
    // Final per-target resolution: multiply once, round once, then ward absorbs, then LF.
    // Gentle Hand (hotbuilds W1a): the first lethal blow a carrier lands on each foe leaves that foe at
    // 1 LF, once per foe per battle. Runs before beforeDefeat/transmigrate: mercy preempts survival drama.
    function gentleSpare(s, src, tgt) {
      if (!src || src.id === tgt.id || src.side === tgt.side || !H.hasTrait(src, "gentleHand") || tgt.gentled) return false;
      tgt.lf = 1; tgt.gentled = true;
      log(s, { kind: "spare", actor: src.id, target: tgt.id, text: `${src.name} stays his hand: ${tgt.name} is left at 1 LF.` });
      return true;
    }
    // Do No Harm (hot-build cuts F2, Florence's value): each foe once, the first hit of hers that would drop
    // them from above 1 LF to 0 leaves them at 1. Same seat as Gentle Hand, her own vow and flag.
    function doNoHarmSpare(s, src, tgt, before) {
      if (!src || src.id === tgt.id || src.side === tgt.side || !H.hasTrait(src, "doNoHarm") || tgt.noHarmed) return false;
      if (!(before > 1)) return false;   // a foe already at 1 LF was not reduced from above 1: no spare, no flag spent
      tgt.lf = 1; tgt.noHarmed = true;
      log(s, { kind: "spare", actor: src.id, target: tgt.id, text: `${src.name} will not be the one: ${tgt.name} is left at 1 LF.` });
      return true;
    }
    // Benevolent Restraint (Aya Kisaragi AK1, R-20261205-96): the same seat again. It spares a foe once and gives it the chance to leave (engine/held-fire.js).
    function restraintSpare(s, src, tgt) {
      if (!src || src.id === tgt.id || src.side === tgt.side || tgt.kind === "asset" || !H.hasTrait(src, "benevolentRestraint") || tgt.offeredMercy) return false;
      tgt.lf = 1; tgt.offeredMercy = true;
      log(s, { kind: "spare", actor: src.id, target: tgt.id, text: `${src.name} will not finish it: ${tgt.name} is left at 1 LF.` });
      H.HeldFire.mercy(s, src, tgt);
      return true;
    }
    // Latch Dose (hot-build cuts F2, Florence): a foe's ranged hit (a line, signal, routed or field delivery
    // from 2+ tiles; never a Strike or a contact hit, never her own side's fire) on her, or on an ally within
    // 2 of her, banks part of the LF it took as Dose (max 12): half when her field is down (a substrate stamp
    // is live) and the shooter stands inside it (primed), a quarter otherwise (rushed). A bank of 4+ at once
    // pays 1 Inspiration through the shared Cash (once a round). Case Notes' mark makes its foe's bank primed.
    function latchDoseBank(s, src, tgt, lfLost, inst) {
      if (!src || !tgt || lfLost <= 0 || s.preview) return;
      if (src.side === tgt.side) return;
      if (inst && (inst.ability === "strike" || inst.delivery === "contact")) return;
      for (const f of Object.values(s.actors || {})) {
        if (!f || f.defeated || f.side !== tgt.side || !H.hasTrait(f, "clinician")) continue;
        if (tgt.id !== f.id && Math.abs(tgt.x - f.x) + Math.abs(tgt.y - f.y) > 2) continue;
        const range = Math.abs(src.x - tgt.x) + Math.abs(src.y - tgt.y);
        if (range < 2) continue;
        let primed = !!f.substrate && Math.abs(src.x - f.x) + Math.abs(src.y - f.y) <= 2, marked = false;
        if (f.caseMark?.target === src.id && (f.caseMark.expiresAt ?? 99) > f.ownerTurns) { primed = true; marked = true; }
        const bank = Math.min(12 - (f.dose || 0), Math.floor(lfLost / (primed ? 2 : 4)));
        if (bank <= 0) continue;
        if (marked) delete f.caseMark;   // the mark is spent only by a bank that actually lands
        f.dose = (f.dose || 0) + bank;
        log(s, { kind: "effect", actor: f.id, target: tgt.id, dose: f.dose, text: `${f.name} catches the shot in her vials: Dose ${f.dose}/12.`, why: [marked ? "Latch Dose: the Case Notes mark makes this catch primed; half banks." : primed ? "Latch Dose: her field is down and the shooter stands in it; half the caught damage banks." : "Latch Dose: rushed, a quarter banks."] });
        if (bank >= 4) H.Inspiration?.cash(s, f, "Noted.");
      }
    }
    // The Look needs no trigger here: actor.js afterHit already rolls it for every theLook carrier
    // (10% per damaging move, once per enemy per turn, reaction eaten outright). A second roll here
    // would double the rate for the Actor (triage 2026-11-04); the Hypnotist gets the Look by holding
    // the trait, and the tests pin the shared trigger, not a new one.
    const TandemAnswer = () => (typeof module === "object" && module.exports ? require("../summons/tandem-answer.js") : globalThis.ConceptCombatTandemAnswer);   // Tandem T5b: the Answer (summons/tandem-answer.js)
    // Tofu sisters (SA4b1, claude-twice-stated-applied-spec; R-20261124-19). Kaiba-shaped like wobble: the trio are
    // event-only enemies with no class-builds rows, so the character (or a granted passive of the same id) is the key.
    // sill_watch: +2 potency on the Archer's ranged technique at a foe that walked, jumped or climbed this round (the
    // three move actions stamp `movedRound`, actions-movement.js). nigari_sets: the Archer's first ranged hit of the battle
    // Slows its target 1 until the end of its next turn (`status.nigariSlow`, read by moveBudgetFor). press_cloth:
    // an ally next to the Warden takes 1 less from an area technique (a field, or any area shape but single: radius, plus,
    // line, cone, board), never below 0.
    const TOFU = { sillWatch: 2, nigariSlow: 1, pressCloth: 1 };
    const tofuHas = (u, cls, pid) => !!u && (u.character === cls || !!u.passives?.[pid]);
    const tofuRanged = (src, tgt, inst) => !!src && !!tgt && !!inst && inst.ability !== "strike" && inst.effect !== "strike" && inst.delivery !== "contact" && Math.abs(src.x - tgt.x) + Math.abs(src.y - tgt.y) >= 2;   // Latch Dose's "ranged" (above)
    const tofuArea = (inst) => !!inst && (inst.delivery === "field" || (!!inst.area?.shape && inst.area.shape !== "single"));   // an area technique: a field, or any shape but single (the reading at ~1099 below)
    const movedThisRound = (s, u) => u.movedRound === s.round;
    // The one reader of an attack's line (R-20261213-124): "high", "middle", "low", or null when it has none. An aim beats height. Only an attack
    // by somebody on one body has a line: areas, conditions, collisions, fire and the rest of the ground have none, and no stance covers them.
    function attackLine(s, src, tgt, inst) {
      if (!inst || !src || !tgt || src.side === tgt.side || !s.actors[src.id]) return null;
      const ab = C.abilities[inst.ability], shape = inst.area?.shape || ab?.area?.shape;
      if (inst.delivery === "field" || (shape && shape !== "single")) return null;
      const St = s.rules.stance;
      if (inst.aimZone) return St.aims[inst.aimZone] || "middle";
      const above = (inst.sourceHeight ?? heightAt(s, src.x, src.y)) > heightAt(s, tgt.x, tgt.y);
      return above || ab?.formRider?.leap || St.leaps.includes(inst.ability) ? "high" : "middle";
    }
    // A stance lasts until its holder changes it, is beaten, held, routed, or moved by someone else. One sweep at the end of every action
    // (actions.js, beside settleHolds), so no forced move or new hold can forget it. moverId: whoever acted may walk and keep the stance.
    function settleStances(s, moverId = null) {
      for (const u of Object.values(s.actors)) {
        const st = u.status?.stance; if (!st) continue;
        const thrown = (st.at[0] !== u.x || st.at[1] !== u.y) && u.id !== moverId;
        const why = u.defeated ? "" : H.grappled(s, u) || u.status.held ? "held fast" : thrown ? "thrown off their feet" : u.routed ? "running" : null;
        if (why === null) { st.at = [u.x, u.y]; continue; }
        u.status.stance = null;
        if (why) log(s, { kind: "effect", actor: u.id, tiles: [[u.x, u.y]], text: `${u.name} loses ${s.rules.stance.names[st.line]}: ${why}.` });
      }
    }
    // The Labyrinth (Math Combat C1): a fallen caster's hedges go with them.
    function clearMaze(s, fallen) {
      const mine = (s.arena.objects || []).filter((o) => o.labyrinth && o.owner === fallen.id);
      if (!mine.length) return;
      s.arena.objects = s.arena.objects.filter((o) => !mine.includes(o));
      log(s, { kind: "expire", actor: fallen.id, tiles: mine.map((o) => [o.x, o.y]), text: `${fallen.name}'s maze falls with them.` });
    }
    // A crew stays tied if the captain falls, whether to a direct hit or her
    // share of one. Each new round spends a remaining turn (turns.js).
    function releaseOwnedStatuses(s, fallen) {
      for (const t of Object.values(s.actors)) for (const k of Object.keys(t.status)) {
        if (k !== "makeFast" && t.status[k]?.owner === fallen.id) t.status[k] = null;
      }
    }
    // After shields, before lethal saves. A fully absorbed hit spends neither fighter's item.
    function itemHit(s, src, tgt, inst, amount, notes) {
      if (amount <= 0) return amount;
      // A Runestone (Mala, R-20261224-14) breaks by itself on the first hit above its limit: no action points, no reaction.
      const stone = s.actors[tgt.id] === tgt && !tgt.defeated ? (tgt.inventory || []).find((id) => amount > (accountItems?.consumables?.[id]?.effect?.negateHit ?? Infinity)) : null;
      if (stone) {
        const name = accountItems.consumables[stone].name; tgt.inventory.splice(tgt.inventory.indexOf(stone), 1); (s.usedItemsLog ||= []).push({ actor: tgt.id, item: stone, auto: true });
        notes.push(`${name} (${tgt.name}) ${amount} → 0 damage.`); log(s, { kind: "item", actor: tgt.id, text: `${tgt.name}'s ${name} cracks and takes the whole blow: ${amount} damage gone.` }); return 0;
      }
      if (!s.itemBuffs) return amount;
      const held = (u) => u && !u.defeated && s.actors[u.id] === u && accountItems?.consumables?.[s.itemBuffs[u.id]];
      const spend = (u, item, sign) => {
        const before = amount;
        amount = roundFn(s)(before * (100 + sign * item.buff.percent) / 100);
        delete s.itemBuffs[u.id];
        notes.push(`${item.name} (${u.name}) ${before} → ${amount} damage.`);
      };
      const attack = held(src), cover = held(tgt);
      // Shoot borrows the Strike damage path. A bow's line Strike is still a Strike.
      if (src !== tgt && inst?.ability === "strike" && !inst.gunShot && attack?.buff?.kind === "strike") spend(src, attack, 1);
      if (cover?.buff?.kind === "wound" || (cover?.buff?.kind === "fire" && Climate?.isFireMove(inst))) spend(tgt, cover, -1);
      return amount;
    }
    function hit(s, src, tgt, inst, potency, why, opts = {}) { const potency0 = potency;
      if (watched && potency > 0 && src?.id === watched.by && tgt && tgt.id !== src.id) watched.struck += 1;   // aimed and delivered: warded, guarded or refused, it counts, as an ordinary attack's target does (settleClassCharge)
      const sealedHit = s.film?.kind === "banquet" || opts.label === "Burial";   // the Chef's table is sealed: every landed hit inside is direct, with or without an inst (no guard, established guard, ward or godly agility)
      if (tgt && inst?.answeredBy?.includes(tgt.id)) { log(s, { kind: "negate", actor: src?.id, target: tgt.id, answered: true, text: `${inst.name} meets ${tgt.name}'s answer and is gone.` }); return 0; }   // My Answer Has Changed (window.js castAnswer)
      if (!opts.bleedOut && potency > 0 && ClassRuntime?.purposeSkips?.(s, src, tgt)) { log(s, { kind: "effect", actor: src?.id, target: tgt.id, text: `${src?.name || "An ally"}'s area leaves ${tgt.name} out: they share the purpose.` }); return 0; }
      if(src&&inst&&H.Contracts&&!H.Contracts.allowed(s,src,inst))return 0;
      potency=H.Contracts?.specialize(s,src,tgt,inst,potency)??potency;
      if (src && potency > 0 && H.hasTrait(src, "battle_scars")) { const n = Math.min(3, H.States?.conditionCount?.(src) || 0); if (n) { potency += n; why = (why || []).concat([`Battle Scars: ${n} condition${n === 1 ? "" : "s"} on ${src.name}: +${n} potency.`]); } }   // Cactus War (SA4c4): +1 per condition held, at most +3
      if (src?.redInk && potency > 0) { potency += 2; why = (why || []).concat(["Red Ink burns in the blood: +2 potency."]); }   // W9.4: the rented strength hits first
      { const lent = potency > 0 ? summonRules?.Tandem?.lentPotency(src) : 0; if (lent) { potency += lent; why = (why || []).concat([`${src.name}'s lent tiles: +${lent} potency.`]); } }   // Tandem T2b: made of what it strikes
      if (potency > 0 && src && tgt && src.side !== tgt.side && tofuHas(src, "tofu_archer", "sill_watch") && tofuRanged(src, tgt, inst) && movedThisRound(s, tgt)) { potency += TOFU.sillWatch; why = (why || []).concat([`Sill Watch: ${tgt.name} moved this round: +${TOFU.sillWatch} potency.`]); }   // Tofu Archer SA4b1
      if (src && potency > 0 && tgt?.prey?.by === src.id) { potency += tgt.prey.bonus; why = (why || []).concat([`${src.name} has noticed ${tgt.name}: +${tgt.prey.bonus} potency.`]); delete tgt.prey; }   // Notice Prey (Eldritch F6): her next hit on the marked foe lands +4, then the mark is spent
      { const bonus = potency > 0 ? (summonRules?.Tandem?.bonusPotency?.(src, tgt) || 0) : 0; if (bonus) { potency += bonus; why = (why || []).concat([`${src.name}'s form potency: +${bonus} potency.`]); } }   // Tandem T4: form strike bonus
      // A bleed-out skips the who-may-hit gates: the wound was dealt when the bleed was applied, this only finishes it.
      if (!opts.bleedOut && (H.Tourist?.is(src) || H.Pip?.is(src)) && src.id !== tgt?.id) return 0;
      if (!opts.bleedOut && (H.PostHuman.blocked(s, src, tgt) || H.Civilian.blocked(s, src, tgt) || H.Visitors?.blocked(s, src, tgt) || H.Factions.blocked(s, src, tgt))) return 0;   // Post-Humanity, civilians, visitors — and heroes, who only fight villains
      if (H.HeldFire?.answers(s, src, tgt, inst, potency)) return 0;   // the foe she spared attacks her: her shot goes first (engine/held-fire.js)
      let preHitHostile = null;   // Stunning Restraint: impact-time hostility for the rider, before attacked() below marks this hit
      if (!opts.bleedOut) {   // a bleed-out (stealth.js) only finishes the drain: no new attack, no standoff reset
        preHitHostile = [...(s.civilians?.hostileTo || [])];
        H.PostHuman.attacked(s, src, tgt);
        H.Civilian.attacked(s, src, tgt);
        H.Factions.attacked(s, src, tgt);
        H.Visitors?.attacked(s, src, tgt, { log });
        if (src && tgt && s.actors[src.id] && src.side !== tgt.side) s.lastClashRound = s.round;
      }   // rules.standoff: an attack between opposing units
      if(!opts.bleedOut && ((src?.permanentAlly && tgt.side==="player") || (tgt.permanentAlly && src?.side==="player")))return 0;
      if (!opts.revealField && !opts.bleedOut && src?.x != null && !dreamCanReach(s,src,inst,tgt.x,tgt.y)) {
        log(s,{kind:"dreamSpace",actor:src.id,target:tgt.id,text:`The sealed dream stops ${inst?.name || "the attack"} from reaching ${tgt.name}.`}); return 0;
      }
      if (!opts.bleedOut && tgt?.status?.hover && inst?.delivery === "contact") {   // Dragon storm wings: contact cannot reach it; lines and fields still can
        log(s, { kind: "effect", actor: src?.id || null, target: tgt.id, text: `${src?.name || "The blow"} passes under ${tgt.name}: the Storm Wings hold it out of reach.`, why: ["Hovering: contact cannot reach it; lines and fields still can."] }); return 0;
      }
      if (Parley && potency > 0 && src && s.actors[src.id] === src) { const no = Parley.blocks(s, src, tgt); if (no) { log(s, { kind: "parley", actor: src.id, target: tgt.id, text: `${src.name} holds back from ${tgt.name}.`, why: [no] }); return 0; } }   // Parley
      if (tgt?.character === "kaiba") {   // the cat cannot be harmed (the civilians noticed anyway, above)
        s.kaibaSwats = (s.kaibaSwats || 0) + 1;
        const lines = ["bats the blow aside without looking up.", "is somewhere else when it lands. Was he ever there?", "yawns through it."];
        log(s, { kind: "kaiba", actor: src?.id || null, target: tgt.id, text: `Kaiba ${lines[s.kaibaSwats % lines.length]}`, why: ["Kaiba cannot be harmed."] });
        // Mala, 2026-10-14: "attacking kaiba should be a terrible decision, AOE restraint highly advised because the police
        // will descend on you and you will be locked out of petting him for the remainder of combat." Any hit counts,
        // an area attack that catches him included.
        if (src?.id && s.actors[src.id] && !tgt.kaiba?.shunned?.[src.id]) {
          ((tgt.kaiba ||= {}).shunned ||= {})[src.id] = true;
          log(s, { kind: "kaiba", actor: tgt.id, target: src.id, shunned: true, text: `Kaiba won't let ${src.name} near him again this battle.`, why: ["Hit the cat, even by catching him in an area, and he is done with you: no petting for the rest of the battle."] });
        }
        return 0;
      }
      if (potency > 0 && TandemAnswer()?.shielded(s, tgt)) { log(s, { kind: "tandemAnswer", actor: src?.id || null, target: tgt.id, held: true, text: `${tgt.name} is held: the blow takes nothing.`, why: ["The Answer holds them at 1 LF (Tandem T5b)."] }); return 0; }   // Tandem T5b: a user waiting on the Answer, or holding (Hold), takes no damage
      if (s.encounterRuntime && src && src.side !== tgt.side && !opts.bleedOut && H.EncounterRuntime?.holdField?.(s, tgt, inst, potency0, H)) return 0; if (src && potency > 0) {
        const band = soulBand(src);
        if (band.potencyMul < 1) { potency *= band.potencyMul; why = (why || []).concat([`A ${band.band} soul weakens the blow (×${band.potencyMul.toFixed(2)}).`]); }
      }
      const possession = src?.status?.onePossession;
      if (possession && possession.expiresAt > src.ownerTurns && (!possession.targetId || possession.targetId === tgt.id)) { potency *= possession.multiplier || 1; why = why.concat([`One Possession focuses this target: ×${possession.multiplier}.`]); }
      if (src?.status?.catharsis && src.status.catharsis.expiresAt > src.ownerTurns) {
        potency *= src.status.catharsis.potencyMul || 1;
        why = why.concat([`Catharsis strengthens the technique ×${src.status.catharsis.potencyMul || 1}.`]);
      }
      if (src && potency > 0 && isTakeoffUnit(src)) {
        const tb = takeoffBonus(src);
        if (tb > 0) { potency += tb; why = why.concat([`Takeoff +${tb} damage${src.takeoff?.completed ? " (complete: doubled)" : ""}.`]); }
      }
        if (chanted(s, tgt.id)) {   // C18 stasis: a wild monster or a dream creature held in a capture chant
          log(s, { kind: "ritual", actor: src?.id || null, target: tgt.id, tiles: [[tgt.x, tgt.y]], text: `${tgt.name || "The monster"} hangs suspended in the chant; the blow cannot land.` }); return 0;
        }
        if (tgt.wild) {
        const summonMul = tgt.summoned ? (src?.passives?.summonDamageDealtMul || 1) : 1;
        if (!inst?.restrained && potency > 0 && (Vows ? Vows.restraintMul(s, src) : 1) !== 1) potency = Vows.restrainPotency(potency);   // Stunning Restraint prices wild-monster hits too
        const causes = summonMul !== 1 ? [...why, `Non-believer deals ×${summonMul} damage to a summoned creature.`] : why.slice();
        const base = Math.max(0, roundFn(s)(potency * summonMul));
        const amount = tgt.form === "unit" ? itemHit(s, src, tgt, inst, base, causes) : base;
        const r = wildRules.hurtMonster(wildSnapshot(s), tgt.id, amount, src && s.actors[src.id] === src ? src.id : null, inst?.wildHoldRounds);
        saveWildWorld(s, r.world);
        // Touching a spined thing: a strike or a contact technique against it poisons the one who touched it.
        const spined = wildRules.data.monsters[tgt.kind]?.poison;
        // Gun system GU5: a line Strike (the ranger's bow at 2+) is not a touch; gunShot already skips. ability===strike alone must not count a line arrow.
        if (spined && src && s.actors[src.id] === src && !src.defeated && potency > 0 && !inst?.gunShot && inst?.delivery !== "line" && (!inst || inst.delivery === "contact" || inst.ability === "strike" || inst.effect === "strike")) applyPoison(s, src, wildRules.data.monsters[tgt.kind], tgt.id, "touched");
        for (const ev of r.events) log(s, { kind: ev.kind, actor: src?.id || null, target: tgt.id, amount: ev.amount, text: ev.text, why: causes });
        const actual=s.wild.find(u=>u.id===tgt.id);
        const hurt = r.events.find((ev) => ev.kind === "wildHurt");
        if (hurt) {
          const remaining = actual ? `${actual.lf}/${actual.maxLF}` : `0/${tgt.maxLF}`;
          log(s, { kind: "damage", actor: src ? src.id : null, target: tgt.id, at: [tgt.x, tgt.y], amount: hurt.amount, lfLost: hurt.amount, ability: inst && inst.ability, text: `${opts.label || (inst ? inst.name : "Hit")} → ${tgt.name}: ${hurt.amount} LF (${remaining}).`, why: causes });
        }
        if (actual && hurt && !s.preview && !opts?.bleedOut && Vows?.tryTaint) { const tp = Vows.tryTaint(s, src, tgt, inst, hurt.amount, {}); if (tp) applyPoison(s, actual, tp, src.id, "tainted"); }   // R-20261130-15: a tainted blade poisons a wild creature too (its tick: wild/monsters.js)
        if (actual && actual.kind === "wolf" && !actual.petBlocked && hurt && src && src.side === "player" && !s.preview) { const had = actual.petTrust > 0; actual.petBlocked = true; actual.petTrust = 0; if (actual.status) delete actual.status.petTrust; if (had) log(s, { kind: "pet", actor: src.id, target: actual.id, text: `${actual.name} will not come near ${src.name} after that hit: no more petting this battle.`, why: ["A player-side hit clears its Trust and blocks this battle's recruitment."] }); }   // PD1 (spec: "a player-side hit on that dog clears Trust and blocks"): any landed player-side hit, at any Trust; the log speaks only when there was Trust to lose, and the Pet row names the block
        if(actual)Performers?.afterHit(s,src,actual,amount,classH());
        ClassRuntime?.spendTrophyEye?.(s, src, amount);   // Trophy Eye: this branch returns before ClassRuntime.afterHit
        if(actual&&inst&&potency>0)ClassRuntime?.magenta?.string?.(s,src,actual,classH());
        checkOutcome(s); return amount;
      }
      if (ClassRuntime?.magenta?.slip?.(s, src, tgt, inst, potency, classH(), opts)) return 0;   // Invisible Strings (Magenta MS2): slipped along a string, before anyone steps in to take it for him
      const aimed = tgt;
      if (ClassRuntime && src && inst && !opts.noRedirect) { const r = ClassRuntime.redirect(s, src, tgt, inst, classH()); if (r === null) return 0; tgt = r; }   // ClassRuntime: intercepts, departures
      if (tgt === aimed && !opts.noRedirect) tgt = stepBetweenReaction(s, src, aimed, inst);   // Step Between, the reaction: only if nothing already took the hit
      const tookFor = tgt !== aimed && tgt.side === aimed.side ? tgt.id : null;   // admiration: an intercept stepped in (deed fires below, only if the hit lands)
      if (tookFor && potency > 0) H.Christmas?.steps(s, aimed, tgt);   // her words as she steps in for her father
      if (potency > 0 && H.prepaidEscape?.(s, src, tgt, inst) === "miss") return 0;   // prepaid escape (machine P4): the designated displacement fires before the hit lands
      if (H.monsterOf(inst)) potency = H.monsterPotency(src, tgt, inst, potency);   // Life Drain: what the gradient allows
      let mult = H.Observation?.damageBonus(s,src,tgt,inst) || 1; const notes = why.slice();
      if (!inst?.restrained && potency > 0 && (Vows ? Vows.restraintMul(s, src) : 1) !== 1) {   // Stunning Restraint: direct custom hits price the live vow here; struck paths already stamped it above
        const before = potency; potency = Vows.restrainPotency(potency);
        notes.push(`Restrained Force: harmful potency ×0.4 (${roundFn(s)(before)} → ${roundFn(s)(potency)}).`);
      }
      if(mult>1)notes.push(`Discernment: ${H.Observation.discoveries(s,src,tgt.id)} discoveries, damage ×${mult.toFixed(2)}.`);
      const flatFr = potency > 0 && tgt.boss && s.bossRush && bossRules?.flatResist ? bossRules.flatResist(tgt) : null, flatPierced = !!flatFr && (!!inst?.piercing || (inst?.damageType || opts.damageType) === "albedo"), flatHolds = !!flatFr && !flatPierced;   // a flat hide (the Oni) is x0.1 whatever else the boss wears: the enraged mass does not stack on it (Mala, 2026-10-31: "oni should be flat")
      if (tgt.boss && bossRules && !flatHolds) { const bossMul = bossRules.damageTakenMul(tgt); if (bossMul !== 1) { mult *= bossMul; notes.push(`${tgt.name}'s enraged mass resists damage ×${bossMul}.`); } }
      { const terr = tgt?.status?.territory; if (potency > 0 && terr && terr.expiresAt > tgt.ownerTurns && terr.tiles?.some(([x, y]) => x >= tgt.x && x < tgt.x + (tgt.size?.w || 1) && y >= tgt.y && y < tgt.y + (tgt.size?.h || 1))) { mult *= 0.75; notes.push(`${tgt.name} stands its hoarded ground: inside its territory it takes 25% less damage.`); } }   // Dragon hoard ward: lure it out
      if (flatFr) { if (flatPierced) notes.push(`Piercing: ${tgt.name}'s hide cannot turn it.`); else { mult *= flatFr.mul; notes.push(`${tgt.name}: ${flatFr.text}`); } }
      if (s.sealedFight && tgt.boss === "sealednext" && s.sealedFight.takenMul && s.sealedFight.takenMul !== 1) { mult *= s.sealedFight.takenMul; notes.push(`The turn after the water leaves, blows against ${tgt.name} are ×${s.sealedFight.takenMul}.`); }
      const damageType = inst?.damageType || opts.damageType || "nigredo";
      if (tgt.awakened && potency > 0) {   // Tsukumogami: it is still a structure — destructive doubles; its material drinks or shatters by channel
        if (inst?.destructive) { mult *= 2; notes.push(`${tgt.name} is still a structure: a destructive blow does double.`); }
        const mat = (vegetation?.data?.rules?.materials || {})[tgt.awakened.material] || {};
        if (mat[damageType]) { mult *= mat[damageType]; notes.push(`${tgt.name}'s ${tgt.awakened.material} body takes ×${mat[damageType]} ${damageType} damage.`); }
        if (H.hasTrait(tgt, "rigid")) { mult *= 0.85; notes.push(`${tgt.name}'s rigid frame takes ×0.85 damage.`); }
        if (H.hasTrait(tgt, "brittle")) { mult *= 1.5; notes.push(`${tgt.name}'s brittle body takes ×1.5 damage.`); }
      }
      if (tgt.structure && potency > 0 && inst?.destructive) { mult *= 2; notes.push(`${tgt.name} is a structure: a destructive blow does double.`); }   // Spirit Totem (SH2): destructive doubles vs a structure guest
      if (isMonster(tgt) && potency > 0) {
        const field = inst?.delivery === "field" || !!opts.field;
        const fire = /ignite|fire|burn/i.test(`${inst?.effect || ""} ${inst?.ability || ""} ${opts.label || ""} ${src?.name || ""}`);
        if (tgt.passive === "incorporeal" && !field && (damageType === "nigredo" || damageType === "albedo")) {
          log(s, { kind: "monsterRule", actor: src?.id || null, target: tgt.id, tiles: [[tgt.x, tgt.y]], text: `${inst?.name || "The blow"} passes straight through ${tgt.name}.`, why: ["Incorporeal: impact and piercing do nothing unless they are a field."] }); return 0;
        }
        if (tgt.passive === "galvanized" && damageType === "rubedo") {
          const healed = Math.max(0, Math.min(10, Math.round(potency), tgt.maxLF - tgt.lf)); tgt.lf += healed;
          log(s, { kind: "monsterRule", actor: src?.id || null, target: tgt.id, tiles: [[tgt.x, tgt.y]], text: `Galvanized: the current feeds ${tgt.name} (+${healed} LF).`, why: ["Resonance heals it instead of harming it."] }); return 0;
        }
        if (tgt.drawback === "brittle" && damageType === "nigredo") { mult *= 2; notes.push("Brittle: impact ×2."); }
        if (tgt.drawback === "tinderDry" && fire) { mult *= 3; tgt.status.burning = 6; notes.push("Tinder-dry: fire ×3, and it catches (6 a turn)."); }
      }
      if (potency > 0 && /ignite|fire|burn/i.test(`${inst?.effect || ""} ${inst?.ability || ""} ${opts.label || ""} ${src?.name || ""}`)) H.cleanseSlimed?.(s, tgt);   // Snail Knight K3: fire bakes slime off (any fighter, not only monsters)
      if (inst?.delivery === "contact" && src && H.hasTrait(tgt, "slimeBody")) H.coatSlimed?.(s, src);   // Snail Knight K3: contact coats even at 0 potency (a Clinch still touches him)
      if (Climate && s.weatherState && inst && src) {
        const sky = Climate.sky(s), micro = Climate.microclimate(moduleArena(s.arena), sky);
        const climateAbility = { ...(C.abilities[inst.ability] || {}), ...inst, concept: inst.concept };
        const climate = Climate.modifier(climateAbility, { from: [src.x, src.y], to: [tgt.x, tgt.y], state: sky, micro, channel: damageType });
        const squallFloor = climate.mul < 1 && /^(rain|squall)$/.test(sky?.id || "") && H.hasTrait(src, "squallWalker");   // TB7 Squall Walker (interaction perks S1b): the floor sits at this call, not in Climate.modifier (ai.js reads that too)
        if (squallFloor) notes.push(`Squall Walker: rain and squalls never weaken its abilities (×${climate.mul} becomes ×1).`);
        else if (climate.mul !== 1) { mult *= climate.mul; notes.push(...climate.notes); }
      }
      if ((src?.summoned || src?.summon || src?.dream?.source === "belief") && tgt.passives?.summonDamageTakenMul && tgt.passives.summonDamageTakenMul !== 1) {
        mult *= tgt.passives.summonDamageTakenMul;
        notes.push(`Non-believer takes ×${tgt.passives.summonDamageTakenMul} damage from a summon.`);
      }
      if (tgt.dream?.source === "belief" && src?.passives?.summonDamageDealtMul && src.passives.summonDamageDealtMul !== 1) {
        mult *= src.passives.summonDamageDealtMul;
        notes.push(`Non-believer deals ×${src.passives.summonDamageDealtMul} damage to a summoned creature.`);
      }
      if (potency > 0 && src?.passives?.damageDealtMul && src.passives.damageDealtMul !== 1) { mult *= src.passives.damageDealtMul; notes.push(`${src.name} deals ×${src.passives.damageDealtMul} with every blow.`); }   // a trait-carried passive (the Vocational maid, R-20261115-63)
      if (src?.form?.golden && potency > 0 && inst?.ability === "strike") { mult *= 1.25; notes.push("Whole: the Integrated Self strikes as one — ×1.25 potency."); }   // techniques already carry Whole in their manifest (engine.js: cost -1, potency x1.25); a strike has no manifest
      if(tgt.outlaw&&src&&presidentRules){const office=Object.values(s.actors).map(h=>presidentUnits(s).find(u=>u.id===h.id)).find(h=>h&&h.side===src.side&&presidentRules.officeValid(h)&&presidentRules.inJurisdiction(h,presidentUnits(s).find(u=>u.id===tgt.id),presidentContext(s)));if(office&&presidentRules.recognizers(office,presidentUnits(s),presidentContext(s)).includes(src.id)){mult*=presidentRules.outlawMul(src.id,presidentUnits(s).find(u=>u.id===tgt.id),[src.id]);notes.push("A recognized ally's attack on an outlaw gains ×1.25 under Due Process.");}}
      const channelSeenBefore = !!s.mirror?.channelsUsed?.includes(damageType);   // R3: remembered threats resist channels used BEFORE this hit
      if (s.mirror && !opts.bleedOut && !s.mirror.channelsUsed.includes(damageType)) s.mirror.channelsUsed.push(damageType);
      // The relationship graph acts here: dampening, compositions, status stripping, attunement bypass (graph/live.js).
      const gl = GraphLive && potency > 0 && !s.rules.graphLiveOff ? GraphLive.damageMods({ s, src, tgt, inst, damageType }) : null;
      if (gl) { mult *= gl.mult; notes.push(...gl.notes); for (const id of gl.used) edgeUsed(s, id); }
      const cr = ClassRuntime && potency > 0 ? ClassRuntime.damageMods(s, src, tgt, inst, damageType, classH()) : null;   // ClassRuntime
      if (cr) { mult *= cr.mult; notes.push(...cr.notes); }
      { const stm = potency > 0 ? H.States?.damageMods(s, src, tgt, inst, damageType) : null; if (stm) { mult *= stm.mult; notes.push(...stm.notes); } }   // States: modifiers on dealt and taken
      { const CY = s.rules.cybernetic; if (CY && potency > 0 && H.hasTrait(tgt, CY.trait)) { mult *= CY.damageMul; notes.push(`Cybernetic ×${CY.damageMul}.`); } }
      // Established Guard: the shield already halved this side. One extra ×0.8, then the flag is spent.
      { const guard = tgt.status?.establishedGuard;
        if (guard?.ready && potency > 0 && !sealedHit && shieldCovers(tgt, src)) {
          const mul = guard.mul ?? 0.8;
          mult *= mul; notes.push(`Established Guard: the next directional defense ×${mul}.`);
          tgt.status.establishedGuard = null;
        } }
      const au = Auras && potency > 0 ? Auras.damageMods(s, src, tgt, inst, auraH()) : null;   // Auras: rings on the field
      if (au) { mult *= au.mult; notes.push(...au.notes); }
      if (potency > 0 && src?.status?.mossMuffle?.until >= s.round) { mult *= src.status.mossMuffle.mul; notes.push(`Moss spirit: the blow is muffled (×${src.status.mossMuffle.mul}).`); }   // SH3: muffle, the live 0.85, for the pulse's round
      if (potency > 0 && tgt?.status?.moonExpose?.until >= s.round) { mult *= tgt.status.moonExpose.mul; notes.push(`Moon spirit: the blow lands harder (×${tgt.status.moonExpose.mul}).`); }   // SH3: expose, the live 1.1, for the pulse's round
      const bd = Bonds && potency > 0 ? Bonds.damageMul(s, tgt, src, classH()) : null;   // Bonds: Blessing of Malnote, Chain of Command
      if (bd && bd.mul !== 1) { mult *= bd.mul; notes.push(bd.note); }
      { const gw = potency > 0 ? H.graveWard?.(s, tgt) : 0;   // ritual burial: a tended grave wards its side's units beside it
        if (gw) { potency = Math.max(0, potency - gw); notes.push(`${tgt.name} stands by a tended grave (−${gw}).`); } }
      if (potency > 0 && H.hasTrait(tgt, "hardy") && inst && (inst.delivery === "field" || inst.terrain === true)) {   // Seedkeeper: Hardy grounds out field/terrain damage
        potency = Math.max(0, potency - 10); notes.push(`${tgt.name} is Hardy: field damage −10.`); }
      if (potency > 0 && H.hasTrait(tgt, "plantKin") && damageType === "citrinitas") { mult *= 1.25; notes.push(`${tgt.name} is Plant-Kin: fire ×1.25.`); }   // LH3: fire taken is citrinitas
      if (potency > 0 && src && src.side !== tgt.side && H.hasTrait(tgt, "carapace") && tgt.carapaceRound !== s.round) {   // Chitinous Archbishop (F3): the first foe hit on her each round loses 3 potency
        tgt.carapaceRound = s.round; potency = Math.max(0, potency - 3); notes.push(`${tgt.name}'s Carapace turns the first hit this round (−3).`); }
      { const gr = potency > 0 ? ClassRuntime?.chef?.resistHit?.(s, src, tgt, inst) : null; if (gr) { potency = Math.max(0, potency - gr.amount); notes.push(gr.note); } }   // Chef W6: Guest Right resists 4 once a round, not from the caster
      if (potency > 0 && src && src.side !== tgt.side && H.hasTrait(tgt, "stoneHide") && inst && (inst.ability === "strike" || inst.effect === "strike" || inst.delivery === "contact") && tgt.stoneHideTurn !== (tgt.ownerTurns ?? 0)) {   // Shardback (F5a): the first foe Strike or contact hit on her each turn of hers loses 2
        tgt.stoneHideTurn = tgt.ownerTurns ?? 0; potency = Math.max(0, potency - 2); notes.push(`${tgt.name}'s Stone Hide turns the first contact hit this turn (−2).`); }
      { const vm = potency > 0 ? (ClassRuntime?.law?.vestmentMul?.(s, src, inst) ?? 1) : 1;   // F3: Binding Vestment halves her named delivery cast from inside it
        if (vm !== 1) { mult *= vm; notes.push(`Cast from inside a Binding Vestment that names ${inst.delivery}: ×${vm}.`); } }
      { // Settlement: a Palisade or Keep shelters adjacent allies of its side (Mala, 2026-10-19).
        const shelter = potency > 0 && (s.arena.objects || []).find((o) => (o.type === "palisade" || o.type === "keep") && (o.hp ?? 0) > 0 && o.side === tgt.side && Math.max(Math.abs(o.x - tgt.x), Math.abs(o.y - tgt.y)) <= 1);
        if (shelter) { mult *= 0.5; notes.push(`${tgt.name} shelters beside the ${shelter.name} (×0.5).`); } }
      const hasAdaptation = tgt.primary === "adaptation" || tgt.secondary === "adaptation";
      const countKey = `${tgt.id}:${damageType}`;
      const hitCount = (s.turnDamageCounts[countKey] || 0) + (potency > 0 ? 1 : 0);
      if (potency > 0) s.turnDamageCounts[countKey] = hitCount;
      const autoRules = C.rules.adaptationAutoAttune || { secondHitMultiplier: 0.75, laterHitMultiplier: 0.5, stackingFloor: 0.4 };
      const autoMultiplier = isTakeoffUnit(tgt) ? 1 : hasAdaptation && hitCount >= 3 ? autoRules.laterHitMultiplier : hasAdaptation && hitCount === 2 ? autoRules.secondHitMultiplier : 1;
      // Room of Trials RT1b (R-20261127-19): divine adaptation. In the Divine Emissary chamber the boss hardens per
      // damage channel for the whole Trial (not per turn): the same falloff numbers as the adaptation kit, its own
      // store (s.divineAdapt, reset at Trial start), no permanent learn. Only the chamber Emissary reads it.
      const divineStore = (s.divineAdapt && tgt.boss === "emissary") ? s.divineAdapt.counts : null;
      const divineHit = divineStore ? (divineStore[damageType] || 0) + (potency > 0 ? 1 : 0) : 0;
      if (divineStore && potency > 0) divineStore[damageType] = divineHit;
      const divineMultiplier = isTakeoffUnit(tgt) ? 1 : divineHit >= 3 ? autoRules.laterHitMultiplier : divineHit === 2 ? autoRules.secondHitMultiplier : 1;
      let braceMultiplier = 1, physicallyBlocked = false; const beforeCover = mult;
      // The stance covers its own line. A hit is halved once (R-20261213-125): beside a Guard the better of the two counts, never both.
      const stance = tgt.status.stance, hitLine = stance && potency > 0 && !inst?.directHit && !sealedHit && !inst?.bypassGuard ? attackLine(s, src, tgt, inst) : null, covered = !!hitLine && hitLine === stance.line;
      let stanceMultiplier = covered ? s.rules.guardMultiplier : 1;
      if ((inst?.directHit || sealedHit) && tgt.status.guard) notes.push(`Direct hit: ${tgt.name}'s guard cannot answer the unpredictable blow.`);
      if (inst?.bypassGuard && tgt.status.guard) notes.push(`Stored energy isn't the original hit: ${tgt.name}'s guard can't answer the release.`);
      if (tgt.status.guard && !inst?.directHit && !sealedHit && !inst?.bypassGuard) {
        const guard = tgt.status.guard;
        if (guard.damageType) {
          if (damageType === guard.damageType && gl?.skipBrace) {
            notes.push(`Adaptive Brace is attuned to ${C.damageTypes[damageType]?.name || damageType}, but this hit slips past it.`);
          } else if (damageType === guard.damageType) {
            braceMultiplier = guard.multiplier || s.rules.guardMultiplier;
            notes.push(`Adaptive Brace resists ${C.damageTypes[damageType]?.name || damageType}: ×${braceMultiplier}.`);
            if (!hasAdaptation) mult *= braceMultiplier;
          } else notes.push(`Adaptive Brace is tuned to ${C.damageTypes[guard.damageType]?.name || guard.damageType}; this ${C.damageTypes[damageType]?.name || damageType} hit is unaffected.`);
        } else {
          let guardMultiplier = guard.multiplier ?? s.rules.guardMultiplier;
          { const er = ClassRuntime?.Teleology?.guardErode(s, src, tgt, guardMultiplier); if (er) { guardMultiplier = er.mult; notes.push(er.note); } }   // Nova Sovereign Guarantee: the guard slips, once
          physicallyBlocked = !!(src && src.side !== tgt.side && (inst || s.actors[src.id] || s.wild?.some(u => u.id === src.id)) && potency > 0 && mult > 0 &&
            roundFn(s)(potency * mult) > roundFn(s)(potency * mult * guardMultiplier));
          if (covered && stanceMultiplier < guardMultiplier) guardMultiplier = stanceMultiplier; stanceMultiplier = 1;
          mult *= guardMultiplier; notes.push(`${tgt.name} is guarding: ×${guardMultiplier}.`);
        }
        if (braceMultiplier < 1) stanceMultiplier = 1;
      }
      if (hitLine) {
        const name = s.rules.stance.names[stance.line];
        if (stanceMultiplier < 1) { physicallyBlocked = mult > 0 && roundFn(s)(potency * mult) > roundFn(s)(potency * mult * stanceMultiplier); mult *= stanceMultiplier; notes.push(`${tgt.name}'s ${name} covers the ${hitLine} line: ×${stanceMultiplier}.`); }
        else if (!covered) notes.push(`${tgt.name}'s ${name} covers the ${stance.line} line; this comes in ${hitLine}.`);
      }
      // The quick Guard (window.js, R-20261222-50): a hit is halved once, so it only makes up the difference to a weaker Guard and adds nothing to a stronger one.
      { const quick = potency > 0 && !inst?.directHit && !sealedHit && inst?.quickGuard?.[tgt.id], had = beforeCover > 0 ? mult / beforeCover * (hasAdaptation ? braceMultiplier : 1) : 0;
        if (quick && had > quick) { physicallyBlocked ||= roundFn(s)(potency * mult) > roundFn(s)(potency * mult * quick / had); mult *= quick / had; notes.push(`${tgt.name} braces quickly (quick Guard): ×${quick}.`); } }
      if (covered && (inst?.announce || inst?.delayed) && !s.preview) {
        log(s, { kind: "deed", deed: "stanceHeavyAnswer", actor: tgt.id, text: `${tgt.name} answers a heavy attack from ${s.rules.stance.names[stance.line]}.` });
        if ((tgt.perkMods?.ranks?.riposte || 0) > 0) {
          tgt.status.riposteReady = true;
          notes.push(`${tgt.name} is poised to Riposte (+2 potency on next Strike).`);
        }
      }
      if (autoMultiplier < 1) notes.push(`Adaptation auto-attunes to repeated ${C.damageTypes[damageType]?.name || damageType} hits this turn (hit ${hitCount}): ×${autoMultiplier}.`);
    if (divineMultiplier < 1) { mult *= Math.max(autoRules.stackingFloor, divineMultiplier); notes.push(`The Divine Emissary adapts to repeated ${C.damageTypes[damageType]?.name || damageType} hits this Trial (hit ${divineHit}): ×${divineMultiplier}.`); }
      // Craftsmanship [opp-adaptation-reads-the-habit]: what is done the same way every time is the easiest thing to prepare
      // for. Against a target that has adapted to this channel, practice counts as bluntedCap stacks.
      { const K = C.concepts.craftsmanship?.craft, st = src?.practice && inst?.ability && src.practice.ability === inst.ability ? src.practice.stacks : 0;
        if (K && st > K.bluntedCap && hasAdaptation && (autoMultiplier < 1 || braceMultiplier < 1)) { mult *= (1 + K.perStack * K.bluntedCap) / (1 + K.perStack * st); notes.push(`Adaptation reads the habit: ${st} practice counts as ${K.bluntedCap} [opp-adaptation-reads-the-habit].`); } }
      if (hasAdaptation && (autoMultiplier < 1 || braceMultiplier < 1)) {
        // Adaptation can combine passive learning with an active Brace, but never
        // reduces a hit below 40% before unrelated modifiers such as cover.
        mult *= Math.max(autoRules.stackingFloor, autoMultiplier * braceMultiplier);
        if (autoMultiplier < 1 && braceMultiplier < 1) notes.push("Adaptation + Adaptive Brace stacking is capped at ×0.4 damage.");
      }
      // Coup de grace: a strike-class hit on a fleeing dread-marked unit lands ×2 and
      // consumes the dread (one-shot; the visage must gaze again). Visage in conditions.js.
      if (tgt.routed && tgt.status?.dread && potency > 0 && (!inst?.ability || inst.ability === "strike")) {
        mult *= 2; delete tgt.status.dread;
        notes.push(`Coup de grace: ${tgt.name} flees in dread — the strike lands ×2.`);
      }
      // AGI Takeoff ledger: replaces generic autoAttune for this unit. The mult comes from
      // exposures BEFORE this hit; the hit then records (deception counts double and teaches
      // every other seen track faster).
      if (isTakeoffUnit(tgt) && potency > 0) {
        const tk = takeoffOf(tgt), tkey = takeoffConceptOf(inst), tname = C.concepts?.[tkey]?.name || (tkey === "strike" ? "strikes" : tkey);
        const lm = takeoffMult(tk.exp[tkey] || 0, tkey);
        if (lm !== 1) { mult *= lm; notes.push(lm === 0 ? `${tgt.name} is immune to ${tname}: no damage.` : `Adaptation ledger learns ${tname} (seen ${tk.exp[tkey] || 0}×): ×${lm}.`); }
        if (!tk.paced) { tk.paced = true; const gain = tgt.maxLF; tgt.maxLF = gain * 2; tgt.lf = Math.min(tgt.maxLF, tgt.lf + gain); notes.push(`${tgt.name}'s takeoff chassis doubles its LF to ${tgt.maxLF} (boss pacing).`); }
        tk.exp[tkey] = (tk.exp[tkey] || 0) + (tkey === "deception" ? 2 : 1);
        if (tkey === "deception") for (const k of Object.keys(tk.exp)) if (k !== tkey) tk.exp[k] += 1;
        if (tk.exp[tkey] >= 5 && !tk.immune.includes(tkey)) {
          tk.immune.push(tkey);
          log(s, { kind: "adapt", actor: tgt.id, concept: tkey, text: `${tgt.name} understands ${tname} now — immune.`, why: [`Adaptation ledger: ${tkey} completed at 5 exposures.`] });
          if (tkey === "deception" && !tk.taught) { tk.taught = s.round; tgt.learned ||= []; if (!tgt.learned.includes("feint")) { tgt.learned.push("feint"); (tgt.learnedBy ||= {}).feint = "watched"; } }
        }
        if (!tk.transcended && (tk.immune.length >= 2 || takeoffBonus(tgt) >= 6)) { tk.transcended = s.round; log(s, { kind: "transcend", actor: tgt.id, text: `${tgt.name} transcends: every opponent now fears it most.`, why: ["2 immunities or takeoff +6: fear aggro."] }); H.PostHuman.join(s, tgt); }
        if (tk.transcended && !tk.completed && tk.immune.length >= 4 && takeoffBonus(tgt) >= 10) { tk.completed = s.round; log(s, { kind: "effect", actor: tgt.id, text: `${tgt.name} completes its takeoff: the bonus doubles. Run.`, why: ["4 immunities and takeoff +10: the runaway bad end."] }); }
      }
      // WF1: a weakness the hero has found pays on every matching hit of their own. Never an ally's, a summon's or a foe's: those mark (below).
      const found = potency > 0 && src?.id === "player" && src.side !== tgt.side ? s.rules.foundWeakness : null;
      if (found && H.insightRules?.foundWeaknesses(s.insight?.decks?.[tgt.id], s.insight?.knowledge?.player?.[tgt.id]?.revealed, (id) => H.hasTrait(tgt, id)).includes(damageType)) { mult *= found.mul; notes.push(`Known weakness: ${(C.damageTypes[damageType]?.name || damageType).split("· ").pop()} damage ×${found.mul}.`); }
      { const m = potency > 0 ? H.InsightMarks?.live(src, tgt) : null; if (m && m.damageType === damageType) { const htr = Math.min(2, tgt.perkMods?.ranks?.hardToRead || 0), mul = Math.max(1, +(m.multiplier - 0.1 * htr).toFixed(2)); mult *= mul; notes.push(`${src.name} presses the weakness it marked: ${C.damageTypes[damageType]?.name || damageType} damage ×${mul}.`); delete tgt.insightMarks[src.id]; } }   // claude-ai-insight-spec IN1/INp
      if (src && tgt.status.tauntProtection?.source === src.id) { mult *= tgt.status.tauntProtection.multiplier; notes.push(`Taunt braces against this source: damage ×${tgt.status.tauntProtection.multiplier}.`); }
      if(tgt.status.exposed&&src?.id!==(tgt.status.exposed.by??tgt.status.exposed.owner)){mult*=1.25;notes.push(tgt.status.exposed.why||"Long View leaves its caster exposed: incoming damage ×1.25 until their next turn.");}
      if (tgt.status.teaBreach && src?.id === tgt.status.teaBreach.by && s.round <= tgt.status.teaBreach.until && inst?.ability !== "strike" && potency > 0) { potency += tgt.status.teaBreach.potencyAdd; notes.push(`Tea Breach: ${src.name}'s technique lands +${tgt.status.teaBreach.potencyAdd} potency.`); }
      if(tgt.status.attention&&src?.id!==tgt.status.attention.target){mult*=1.25;notes.push("Inattentional blindness: an attacker outside the attended target deals ×1.25 damage.");}
      if(tgt.status.immovable&&damageType==="nigredo"){mult*=0.8;notes.push("Immovable blunts impact damage ×0.8.");}
      // Dense Muscle (Mala, 2026-10-19): ×0.8 to everything but piercing — the Albedo channel ("· piercing")
      // and piercing-quality blows (rite-sealed) punch through. Ward absorbs first (external), muscle after.
      if (potency > 0 && H.hasTrait(tgt, "denseMuscle")) {
        if (damageType === "albedo" || inst?.piercing) notes.push("Piercing: dense muscle cannot turn it.");
        else { mult *= 0.8; notes.push("Dense Muscle turns most of the blow ×0.8."); }
      }
      { const fm = potency > 0 ? H.fruitTakenMul?.(s, tgt, inst, damageType) : null; if (fm) { mult *= fm.mul; notes.push(...fm.notes); } }   // Sinkerfruit: Drained, Coil's give (engine/fruit.js)
      const dealtMul = src?.passives?.channelDealtMul?.[damageType] || 1;   // MJ items: attacker-side channel boost (channelDamageMul is read on the TARGET, so >1 there would hurt the wearer)
      if (dealtMul !== 1 && potency > 0) { mult *= dealtMul; notes.push(`${src.name}'s gear lends ${C.damageTypes[damageType]?.name || damageType} damage ×${+dealtMul.toFixed(2)}.`); }
      const channelMul = tgt.passives?.channelDamageMul?.[damageType] || 1;
      if (channelMul !== 1) { mult *= channelMul; notes.push(channelMul < 1 ? `Protection reduces ${C.damageTypes[damageType]?.name || damageType} damage ×${+channelMul.toFixed(2)}.` : `A critical weakness to ${C.damageTypes[damageType]?.name || damageType}: ×${+channelMul.toFixed(2)}.`); }
      if (tgt.status.lawsProtection?.expiresAt > tgt.ownerTurns) { mult *= tgt.status.lawsProtection.multiplier; notes.push(`${tgt.status.lawsProtection.label || "The King's Law"} reduces damage ×${tgt.status.lawsProtection.multiplier}.`); }
      if (tgt.status.rememberedThreats?.expiresAt > tgt.ownerTurns && channelSeenBefore) { mult *= tgt.status.rememberedThreats.multiplier; notes.push(`${tgt.status.rememberedThreats.label || "Remembered Threats"} resists a previously seen channel ×${tgt.status.rememberedThreats.multiplier}.`); }
      if (opts.damageMul && opts.damageMul !== 1) { mult *= opts.damageMul; notes.push(`Equipment changes this hit ×${opts.damageMul}.`); }
      if (inst?.holy && s.rules.holy && isFell(tgt)) { mult *= s.rules.holy.fellMul; notes.push(`Holy power: ${tgt.name} is a dream creature, a summon or one of the fell ×${s.rules.holy.fellMul}.`); }   // docs/holy.md
      const dreamMods = dreamSpaceRules?.modsFor(tgt, s.dreamSpace, s.arena.objects) || {};
      { const ogMul = tgt.dream ? (OG()?.dreamDamageMul?.(src, tgt, s.arena.objects) || 1) : 1; if (ogMul !== 1) { mult *= ogMul; notes.push(`Orgonite grounds the dream: damage ×${ogMul}.`); } }
      { const charmMul = src?.dream ? (OG()?.charmDamageMul?.(tgt) || 1) : 1; if (charmMul !== 1) { mult *= charmMul; notes.push(`The orgonite charm softens the dream: damage ×${charmMul}.`); } }
      { const leapMul = OG()?.relocatedHitMul?.(src, tgt, s.round) || 1; if (leapMul !== 1) { mult *= leapMul; notes.push(`Orgonite charm against a leap this round: damage ×${leapMul}.`); } }   // OT1: Charm / drilled vs relocatedRound
      if (dreamMods.damageTakenMul && dreamMods.damageTakenMul !== 1) { mult *= dreamMods.damageTakenMul; notes.push(`Dream Space shields its summon: damage ×${dreamMods.damageTakenMul}.`); }
      if (tgt.form?.golden) { const gm = bossRules?.data?.integratedSelf?.damageTakenMul ?? 0.75; mult *= gm; notes.push(`The Integrated Self takes ×${gm} damage.`); }
      let formFlat = 0;
      { const cut = tgt.passives?.guardLineCut || 0;   // Wave shield (Marine Chemist MC2): only behind a guard this hit has to go through
        if (cut && potency > 0 && inst?.delivery === "line" && damageType === "rubedo" && tgt.status.guard && !inst.directHit && !sealedHit && !inst.bypassGuard) { formFlat -= cut; notes.push(`Wave shield: ${cut} off a resonance line while guarding.`); } }
      { const gd = potency > 0 ? ClassRuntime?.homology?.guard(s, src, tgt, inst) : 0; if (gd) { formFlat -= gd; notes.push(`Ancestral Guard: ${gd} off the damage to ${tgt.name} (a guarded technique).`); } }   // Homology H5: the first cast of a guarded technique, once
      { const pf = potency > 0 ? (ClassRuntime?.pratfallFlat?.(s, src, tgt, inst, potency) || 0) : 0; if (pf) { formFlat += pf; notes.push(`Pratfall Timing: ${-pf} off the first 10+ technique this round.`); } }   // Clown SA4a
      { const gf = potency > 0 ? (ClassRuntime?.graniteFlat?.(s, src, tgt, inst, potency) || 0) : 0; if (gf) { formFlat += gf; notes.push(`Granite Chin: ${-gf} off the first damage this round.`); } }   // MMA Alternate SA4c2
      { const sm = potency > 0 ? (ClassRuntime?.settleMight?.(s, src, tgt, inst, potency) || 0) : 0; if (sm) { formFlat += sm; notes.push(`Settled${src.status?.hometown ? " Hometown" : ""}: +${sm} potency on its claimed tile.`); } }   // MMA Alternate SA4c2
      if (bossRules?.formDamage && (tgt.form?.learned || src?.form?.learned)) { const fd = bossRules.formDamage(src, tgt, inst, damageType, potency); mult *= fd.mul; formFlat += fd.flat; notes.push(...fd.notes); }   // learned forms
      if (tgt.form?.worn && damageType === "nigredo" && potency > 0 && H.Injury.gradeOf(tgt, "arms") < 2) { const hide = s.rules.colossus.hide; formFlat -= hide; notes.push(`${tgt.form.name}: its arms take ${hide} off a Nigredo hit.`); }
      // Ceaseless Adaptation (the Cyborg form, docs/brain-chip.md): the count lives on the form, one number per damage
      // type, for as long as the form lasts. Never an immunity. Adaptation's own auto-attune takes its place if he has it.
      if (tgt.form?.adaptation && potency > 0) {
        const K = tgt.form.adaptation, seen = (tgt.form.hits ||= {}), n = (seen[damageType] || 0) + 1; seen[damageType] = n;
        if (n >= K.fromHit && !hasAdaptation && H.hasTrait(tgt, "ceaselessAdaptation")) { mult *= K.mul; notes.push(`Ceaseless Adaptation: ${C.damageTypes[damageType]?.name || damageType} hit ${n} of this form, ×${K.mul}.`); }
      }
      if (inst?.concept === "diffusion" && vegetation?.shadesDiffusion?.(s.arena, tgt.x, tgt.y)) {
        mult *= 0.5;
        notes.push("Kou canopy shade halves Diffusion damage at this tile.");
      }
      if (potency > 0) { const toon = AB()?.cushion(s, src, tgt, abDeps()); if (toon?.note) { mult *= toon.mul; notes.push(toon.note); } }   // Animated Body: ordinary blows ×0.25, orgonite or a dream lands in full
      if (potency > 0 && opts.label !== "Burial") { const half = AB()?.lineage(s, src, tgt, abDeps()); if (half?.note) { mult *= half.mul; notes.push(half.note); } }   // Half-breed HL1: a blow from this Dimension ×0.8
      // Godly Agility (biology): a rolled 25-100% of every attack and technique slides off him — unless it lands direct.
      if (potency > 0 && src && H.hasTrait(tgt, "godlyAgility")) {
        if (inst?.directHit || sealedHit) notes.push("Direct hit: not even godly agility finds an angle on it.");
        else { s.godlyN = (s.godlyN || 0) + 1;
          const slip = 0.25 + H.seededChance(`${s.seed}:godly:${tgt.id}:${s.godlyN}`) * 0.75;
          mult *= (1 - slip); notes.push(`Godly agility: ${Math.round(slip * 100)}% of the blow never touches him.`); }
      }
      let dmg = opts.label === "Burial" ? potency : Math.max(flatHolds ? 1 : 0, roundFn(s)(potency * mult) + (potency > 0 ? formFlat : 0)), warded = 0, wardBroke = false, wardHide = false;
      EmergentIdeas?.syncSummonWards(s);
      if (dmg > 0 && src && src.id !== tgt.id && !opts.bleedOut && opts.label !== "Burial") H.mysteryBeforeHit?.(s, tgt, src);   // Falling earth is not an attacking unit.
      if ((inst?.directHit || sealedHit) && tgt.status.ward && dmg > 0) notes.push(`Direct hit: the ward cannot catch what it cannot read (${tgt.status.ward.protection} protection untouched).`);
      if (inst?.piercing && tgt.status.ward && dmg > 0) notes.push(`Piercing: the strike passes through the ward (${tgt.status.ward.protection} protection untouched).`);
      const willThroughHide = !!(inst?.carriesWill && tgt.status.ward?.hide && dmg > 0);   // Mala 2026-11-02: Steel will goes through a borrowed hide (Hidefruit counter)
      if (willThroughHide) notes.push(`Steel will: the blow goes through the borrowed hide (${tgt.status.ward.protection} protection untouched).`);
      const echoStackedBypass = !!(inst?.echoGuardBypass && (tgt.states?.contradiction?.count ?? 0) > 0 && s.paradoxEchoBypassed?.[tgt.id] !== s.round);
      if (tgt.status.ward && dmg > 0 && !inst?.directHit && !sealedHit && !inst?.piercing && !willThroughHide) {
        const w = tgt.status.ward;
        const bypass = echoStackedBypass ? Math.min(w.protection, inst.echoGuardBypass) : 0;
        const effProt = Math.max(0, w.protection - bypass);
        if (bypass > 0 && !s.preview) (s.paradoxEchoBypassed ||= {})[tgt.id] = s.round;
        const absorbed = Math.min(effProt, dmg); warded = absorbed; wardHide = !!w.hide; wardBroke = w.protection - absorbed <= 0;
        w.protection -= absorbed; dmg -= absorbed;
        notes.push(`${w.label || "Fortress ward"} absorbs ${absorbed} (${w.protection} left).`);
        if (w.protection <= 0) { tgt.status.ward = null; notes.push("The ward breaks."); }
        else if (w.gazeCover) { tgt.status.ward = null; notes.push("The projected gaze spends itself on the one shot."); }   // W1c cover: a projection stops one shot even when it has protection to spare
        if (warded > 0) (typeof module === "object" && module.exports ? (() => { try { return require("../mythic-plants/sammu.js"); } catch { return null; } })() : globalThis.ConceptCombatSammu)?.bankAfterWard(s, tgt, warded, w, { hasTrait: H.hasTrait, log: H.log });   // Šammu SN1a2: a Sleeve ward banks what it prevented (lazy per hit, like the OG/AB getters above)   (below the gazeCover else, which binds to the protection check: stage fix, outside read BROKEN)
        if (warded > 0) ClassRuntime?.gladiatrix?.warded(s, tgt, w, src, log);   // the Gladiatrix GL1: a foe's blow caught on Laurel Guard is a trick the crowd counts
        // Resonant Heirlooms JI1: a tagged Guqin ward banks its actual prevention (up to 6) as memory.
        if (warded > 0 && w.guqin && !w.guqin.closed) {
          const banked = INS_JI1()?.bank(s, w.guqin, warded, H);
          if (banked > 0) notes.push(`Unbroken Listening remembers ${banked} of it.`);
        }
        if (warded > 0 && w.perf && tgt.side === s.actors?.[w.perf.caster]?.side) INS_JI1()?.credit(s, w.perf, warded, H);   // JI1c True Performance: a refined ward's actual prevention credits its cast (not the 6 bank cap, not closed by a cash)
      }
      // Preservation is part of the asset. Each new book absorbs four points across hits.
      if (tgt.kind === "asset" && tgt.preservationLeft > 0 && dmg > 0) {
        const n = Math.min(dmg, tgt.preservationLeft);
        tgt.preservationLeft -= n; dmg -= n; warded += n;
        notes.push(`Preservation absorbs ${n}. ${tgt.preservationLeft} left.`);
      }
      const collageWard=activeTerrainEffect(s,"pastedFragment",tgt.x,tgt.y);
      if(opts.label !== "Burial" && collageWard?.fragment?.kind==="wallProtection10"&&dmg>0){const absorbed=Math.min(collageWard.fragment.value?.protection||10,dmg);dmg-=absorbed;collageWard.fragment.value.protection=(collageWard.fragment.value.protection||10)-absorbed;notes.push(`Pasted wall fragment absorbs ${absorbed} damage (${collageWard.fragment.value.protection} protection remains).`);if(collageWard.fragment.value.protection<=0)s.terrainEffects=s.terrainEffects.filter(e=>e!==collageWard);}
      if (opts.label !== "Burial" && covered && dmg > 0 && (tgt.perkMods?.ranks?.rootedStance || 0) > 0 && s.rootedStanceUsed?.[tgt.id] !== s.round) {
        (s.rootedStanceUsed ||= {})[tgt.id] = s.round;
        const rank = Math.min(2, tgt.perkMods.ranks.rootedStance), cut = Math.min(dmg, rank);
        dmg -= cut;
        notes.push(`Rooted Stance (rank ${rank}): -${cut} LF on the first covered hit this round.`);
      }
      if (opts.label !== "Burial" && dmg >= 6 && (tgt.passives?.wobble || tgt.character === "tofu_yokai") && s.wobbleUsed?.[tgt.id] !== s.round) {   // Wobble: soft curd absorbs the first hard hit each round (kaiba-shaped grant: no brief-passive path for enemies yet)
        (s.wobbleUsed ||= {})[tgt.id] = s.round;
        dmg = Math.max(0, dmg - 2);
        notes.push(`${tgt.name} wobbles: soft curd absorbs 2 of the blow (first hard hit this round).`);
      }
      if (dmg > 0 && tofuArea(inst)) {   // Press Cloth (Tofu Warden SA4b1): an ally beside her takes 1 less from an area technique, never below 0
        const press = Object.values(s.actors).find((w) => w && w.id !== tgt.id && !w.defeated && !w.notArrived && w.side === tgt.side && tofuHas(w, "tofu_warden", "press_cloth") && H.dist(s, w.x, w.y, tgt.x, tgt.y) === 1);
        if (press) { dmg = Math.max(0, dmg - TOFU.pressCloth); notes.push(`Press Cloth: ${press.name} beside ${tgt.name} takes ${TOFU.pressCloth} off the blast.`); }
      }
      { const napa = opts.label !== "Burial" && dmg > 0 && H.Communion?.totemAura?.(s, tgt, "hitLess", H.dist);   // Napa Totem (ingredient totems T2): its leaves take 2 off every hit on an ally within 2, never below 1
        const cover = opts.label !== "Burial" && dmg > 0 && tgt.status?.forestCover?.until >= s.round ? tgt.status.forestCover : null;   // SH3 Forest spirit: the same cut for the pulse's round, and it does not add to a Napa totem
        if (napa) { if (dmg > napa.def.hitFloor) { const cut = Math.min(napa.def.hitLess, dmg - napa.def.hitFloor); dmg -= cut; notes.push(`${napa.totem.name}: −${cut} (its leaves layer over ${tgt.name}).`); } }
        else if (cover && dmg > cover.floor) { const cut = Math.min(cover.less, dmg - cover.floor); dmg -= cut; notes.push(`Forest spirit: −${cut} (its cover does not stack with a Napa totem).`); } }
      { const spiritTotem = opts.label !== "Burial" && dmg > 0 && Object.values(s.actors).find((u) => !u.defeated && u.companion?.guest && u.companion.key === "spirit_totem" && u.side === tgt.side && H.dist(s, u.x, u.y, tgt.x, tgt.y) <= 2);   // Spirit Totem (SH2): allies within 2 take 2 less, never below 1 (Napa's rule, read off the unit; stacks with Napa)
        if (spiritTotem && dmg > 1) { const cut = Math.min(2, dmg - 1); dmg -= cut; notes.push(`${spiritTotem.name}: −${cut} (it stands over ${tgt.name}).`); } }
      if (dmg > 0 && src && H.Christmas?.holds(s, src, tgt)) { dmg = 0; notes.push(H.Christmas.family(src, tgt) ? (src.toy || tgt.toy ? "The toys and the family that made them never hurt each other." : "Father and daughter never hurt each other.") : `${src.name} will not hurt her.`); }
      if (dmg > 0 && opts.label !== "Burial" && H.Invasion?.unmarked(s, tgt)) { dmg = 0; notes.push(`Not a mark on him. ${tgt.name} looks at his arm, surprised.`); }   // IV1: the first hit on Supernova each battle
      const christmasDebt = tgt.status?.christmasDebt || null;
      const invoice = christmasDebt && opts.label !== "Burial" && dmg > 0 ? H.Christmas?.collect(s, tgt, inst, notes) : null;
      if (invoice) dmg += invoice.add;
      const packed = tgt.inventory?.length || 0;
      if (opts.label !== "Burial") dmg = itemHit(s, src, tgt, inst, dmg, notes);
      const stoneBroke = (tgt.inventory?.length || 0) < packed;   // a Runestone took the blow: the screen shows it break (Mala, R-20261224-35)
      let parachute = false;
      if (opts.label !== "Burial" && dmg > 0 && tgt.form?.learned && bossRules?.formBeforeApply) { const pb = bossRules.formBeforeApply(tgt, dmg); if (pb.release) { dmg = pb.dmg; parachute = true; tgt.parachuteUsed = true; notes.push("Golden Parachute: the form gives out before the founder does."); } }
      if (opts.label !== "Burial" && dmg > 0 && dmg >= tgt.lf && tgt.passives?.surviveLethalOnce && !tgt.bristleconeUsed) {
        dmg = Math.max(0, tgt.lf - 1); tgt.bristleconeUsed = true;
        notes.push("Bristlecone ring strips bark to survive this lethal hit once, leaving 1 LF.");
      }
      if (opts.label !== "Burial" && dmg > 0 && dmg >= tgt.lf && tgt.sagaWard && !tgt.sagaEndingRefused) {   // J6 Refuse the Ending: a warded saga refuses its ending, once
        dmg = Math.max(0, tgt.lf - 1); tgt.sagaEndingRefused = true; tgt.sagaWard = false;
        notes.push(`${tgt.name}'s saga refuses to end: death turned aside at 1 LF.`);
      }
      { const ll = opts.label !== "Burial" && dmg > 0 && dmg >= tgt.lf && tgt.lf > 0 && H.Communion?.totemAura?.(s, tgt, "longLife", H.dist);   // Noodle Totem, Long Life (T2): after the unit's own survive-at-1 effects above, once per totem
        if (ll) { dmg = Math.max(0, tgt.lf - 1); ll.host.totem = null; notes.push(`Long Life: the ${ll.totem.name} keeps ${tgt.name} standing at 1 LF, then goes back to sleep.`); } }
      H.Christmas?.refund(tgt, christmasDebt, dmg, notes); H.Christmas?.struck(s, src, tgt, dmg);
      let sharedVictims = [];
      // Make Fast shares one post-mitigation hit per crew and round. Reuse the linked damage
      // path below so members get the same pain, concentration, defeat and pact bookkeeping.
      const rope = tgt.status.makeFast, captain = rope && s.actors[rope.owner];
      const lashed = captain && captain.ownerTurns < rope.expiresAt && captain.makeFastRound !== s.round;
      const burden = tgt.status.sharedBurden;
      if (opts.label !== "Burial" && dmg > 0 && (lashed || burden?.expiresAt > tgt.ownerTurns)) {
        const members = Object.values(s.actors).filter(u => !u.defeated && u.side === tgt.side && (lashed
          ? u.status.makeFast?.owner === captain.id && u.status.makeFast.expiresAt > captain.ownerTurns
          : u.status.sharedBurden?.group === burden.group && u.status.sharedBurden.expiresAt > u.ownerTurns));
        if (members.length > 1) {
          const total = dmg, each = Math.floor(total / members.length), extra = total % members.length;
          if (lashed) captain.makeFastRound = s.round;
          const shareOf = new Map(members.map((u, i) => [u.id, each + (lashed ? (u === tgt ? extra : 0) : (i < extra ? 1 : 0))]));
          // Mitsuko MAX (MX1): a carried link sends its most-hurt member's share to the carrier (never the other way).
          const carrier = !lashed && burden.carrier && members.find(u => u.id === burden.carrier);
          const weakest = carrier && members.filter(u => u !== carrier).sort((a, b) => a.lf / (a.maxLF || 1) - b.lf / (b.maxLF || 1) || (a.id < b.id ? -1 : 1))[0];
          const carried = !!(weakest && shareOf.get(weakest.id) > 0);
          if (carried) {
            shareOf.set(carrier.id, shareOf.get(carrier.id) + shareOf.get(weakest.id)); shareOf.set(weakest.id, 0);
            notes.push(`${carrier.name} carries ${weakest.name}'s share of the link.`);
          }
          sharedVictims = members.filter(u => u !== tgt && !(carried && u === weakest));   // as before, every other member takes its share (even 0); only the carried member is skipped
          dmg = shareOf.get(tgt.id);
          sharedVictims.forEach((u, i) => {
            const share = shareOf.get(u.id), beforeShare = u.lf;
            u.lf = Math.max(AB()?.bleedFloor(s, u, abDeps()) || 0, u.lf - share); u.lastDamageType = damageType; concentrationCheck(s, u, beforeShare - u.lf); H.Instinct.painCheck(s, u, beforeShare - u.lf); H.Interact?.eggHit(s, u, beforeShare - u.lf, H);
            if (src?.id && src.id !== u.id && beforeShare > u.lf) u.lastHit = { by: src.id, round: s.round };   // C6 retaliation: remember who hurt you
            if (potency > 0 && beforeShare > u.lf) u.ego = Math.min(1, Math.max(0, (u.ego ?? 0.5) - (mult >= 0.99 ? 0.12 : 0.03)));   // C7 ego
            H.steadyNerve?.(s, u);
            if(beforeShare>u.lf) u.pain={v:Math.min(1,(u.pain?.v||0)*Math.pow(0.5,Math.max(0,s.round-(u.pain?.round||s.round)))+(beforeShare-u.lf)/(u.maxLF||30)),round:s.round};
            log(s, { kind: "damage", actor: src?.id || null, target: u.id, at: [u.x,u.y], amount: beforeShare-u.lf, damageType,
              text: lashed ? `${u.name} takes ${beforeShare - u.lf} LF of the blow through Make Fast.` : carried && u === carrier ? `${u.name} carries ${beforeShare-u.lf} LF of the blow through the link, ${weakest.name}'s share included.` : `${u.name} shares ${beforeShare-u.lf} LF of the blow through ${summonRules?.data?.summons?.mitsuko?.name || "Mitsuko"}'s link.`,
              why: [`${total} post-mitigation LF was split among ${members.length} linked allies${carried ? `; ${carrier.name} took ${weakest.name}'s share` : ""}.`] });
          });
          notes.push(`${lashed ? "Make Fast" : "Shared Burden"} distributes ${total} damage across ${members.length} linked allies.`);
        }
      }
      { const red = opts.label === "Burial" ? 0 : (summonRules?.Tandem?.damageReduction?.(tgt) || 0); if (red > 0 && dmg > 0) { dmg = Math.max(1, dmg - red); notes.push(`Carapace: -${red} damage.`); } }   // Tandem T4: hardened carapace
      { const toon = opts.label === "Burial" ? null : AB()?.spare(s, src, tgt, dmg, abDeps()); if (toon && toon.dmg !== dmg) { dmg = toon.dmg; if (toon.note) notes.push(toon.note); } }   // Animated Body: a lethal ordinary blow flattens, never finishes (the last guard before LF moves)
      const before = tgt.lf;
      if (opts.label === "Burial") tgt.lf = Math.max(0, tgt.lf - dmg);
      else if (tgt.form?.golden && bossRules) {
        const formHit = bossRules.damageForm(tgt, dmg); Object.assign(tgt, formHit.player); dmg = formHit.absorbed;
        for (const ev of formHit.events) log(s, ev);
        shedFragment(s, tgt, formHit.absorbed);
      } else if (isMonster(tgt)) {
        let left = tgt.lf - dmg;
        if (left <= 0 && tgt.passive === "immortal" && !EM.sunlit(tgt.x, tgt.y, monsterCtx(s))) { left = 1; notes.push("Immortal: out of the sun, it cannot be finished."); }
        tgt.lf = Math.max(0, left);
        if (tgt.lf === 0 && tgt.passive === "reassemble") tgt.scattered = tgt.drawback === "brittle" && damageType === "nigredo";   // bones scattered by impact stay down
      } else if (!H.Greedigut?.absorbs(s, src, tgt, dmg, notes)) tgt.lf = Math.max(0, tgt.lf - dmg);
      H.Greedigut?.onHostDown?.(s, tgt);
      if (before > tgt.lf && tgt.status?.listening && src && src.side === tgt.status.listening.side) {
        delete tgt.status.listening;
        notes.push(`${tgt.name} stops listening: a blow from that side.`);
      }
      if (s.sealedFight && tgt.boss === "sealednext") {
        s.sealedFight.lf = tgt.lf;
        if (tgt.lf <= 0) {
          const SN = typeof module === "object" && module.exports ? require("../sealed-next.js") : globalThis.ConceptCombatSealedNext;
          SN?.ownerDown?.(s.sealedFight);
        }
      }
      if (tgt.lf === 0 && tgt.status?.submission && src && s.actors[tgt.status.submission.by]?.side === src.side) { tgt.lf = 1; notes.push("Pressed for a submission: the hunt is for surrender, not a kill."); }
      if (tgt.lf === 0 && before > 0 && H.RivalAims?.merciful?.(s, src, tgt)) { tgt.lf = 1; log(s, { kind: "spare", actor: src.id, target: tgt.id, text: `Beaten, not broken: ${tgt.name} stands at 1 LF.` }); }   // Rival Aims RA2: a fired mercy floors the bound side's hits at 1 LF (modes/rival-aims.js merciful)
      if (tgt.lf === 0 && summonRules?.Tandem?.unbound(tgt)) { tgt.lf = 1; notes.push("Unbound: it cannot be killed, only endured."); }   // Tandem T2c: the ordeal's tandem (summons/tandem-trial.js)
      if (invoice?.spared) H.Christmas.spare(tgt, invoice.gold ? dmg : before - tgt.lf, notes);
      H.Invasion?.struck(s, tgt, before - tgt.lf);   // IV1: one hard hit startles Cosmos
      if (dmg > 0) H.Tourist?.hurt(s,tgt,dmg,H.touristH());
      if (dmg > 0) H.Pip?.hurt(s,tgt,dmg,H.pipH(),src);
      if(before>tgt.lf) tgt.pain={v:Math.min(1,(tgt.pain?.v||0)*Math.pow(0.5,Math.max(0,s.round-(tgt.pain?.round||s.round)))+(before-tgt.lf)/(tgt.maxLF||30)),round:s.round};
      // (pocket model: snap-back is a concentration roll now — the soul channel in concentrationCheck below.)
      tgt.lastDamageType = damageType;
      const riteRider = inst?.riteBleed ?? (src?.riteAugment?.checked?.[inst?.ability] ? src.riteAugment.bleedRider : 0);
      const knife = !(riteRider > 0) && inst?.ability === "strike" ? src?.passives?.strikeBleed : null;   // Chef Knives: a landed Strike opens the same wound (drain 2, 2 turns), same replace rule
      if ((riteRider > 0 || knife?.drain > 0) && before > tgt.lf && !tgt.defeated) {   // Rites (Muse-2): blood-sealed techniques open the victim — gated on dealt, per the ward ruling
        const rider = riteRider > 0 ? riteRider : knife.drain, turns = riteRider > 0 ? 2 : (knife.turns ?? 2), cur = tgt.status.bleed;
        if (!cur || (cur.drain ?? 0) < rider) {
          tgt.status.bleed = { drain: rider, until: tgt.ownerTurns + turns, owner: src.id };
          log(s, { kind: "bleed", actor: tgt.id, text: riteRider > 0 ? `${tgt.name} bleeds from the rite-sealed wound (${rider} LF a turn, 2 turns).` : `${tgt.name} bleeds from the knife wound (${rider} LF a turn, ${turns} turns).` });
        }
      }
      if (opts.label !== "Burial" && src?.id && src.id !== tgt.id && before > tgt.lf) tgt.lastHit = { by: src.id, round: s.round };   // C6 retaliation: remember who hurt you
      // C7 ego / self-respect (muse sandbox batch 6). Landing an attack lifts the attacker; a whiff costs more than a hit
      // gives. Being hit clean costs the defender; a mitigated hit (guard, adaptation, edges, climate: mult < 1) costs little.
      // Gated on potency so builders and healers do not bleed ego. Read by ai/workflow.js: bold >= 0.7, cowed <= 0.3.
      if (src?.id && src.id !== tgt.id && potency > 0) {
        const landed = before > tgt.lf || sharedVictims.some(u => u.lastHit?.by === src.id && u.lastHit.round === s.round);
        src.ego = Math.min(1, Math.max(0, (src.ego ?? 0.5) + (landed ? 0.08 : -0.15)));
        H.steadyNerve?.(s, src);
      }
      if (potency > 0 && before > tgt.lf) tgt.ego = Math.min(1, Math.max(0, (tgt.ego ?? 0.5) - (mult >= 0.99 ? 0.12 : 0.03)));
      if (inst && potency > 0 && src?.id) ClassRuntime?.magenta?.string?.(s, src, tgt, classH());   // Invisible Strings: what he hits is strung
      if (before > tgt.lf) H.steadyNerve?.(s, tgt);   // Thrill Seeker: the blow that hurts him is the blow that wakes him
      // The Perimeter Guardian's true form (summons-data.js trueForm.adapt): a type that wounds it is resisted a step more from then on.
      const adapt = tgt.trueFormTraits?.includes("whatHuntedMe") && tgt.lf > 0 && before > tgt.lf ? summonRules?.data.summons[tgt.summon?.key]?.trueForm?.adapt : null;
      if (adapt) {
        const now = tgt.passives?.channelDamageMul?.[damageType] ?? 1, next = Math.max(adapt.floor, +(now * adapt.perHit).toFixed(4));
        if (next < now) {
          tgt.passives = { ...(tgt.passives || {}), channelDamageMul: { ...(tgt.passives?.channelDamageMul || {}), [damageType]: next } };
          log(s, { kind: "adapt", actor: tgt.id, text: `${tgt.name} learns the shape of that: ${C.damageTypes[damageType]?.name || damageType} damage to it is now ×${+next.toFixed(2)}.` });
        }
      }
      if (potency > 0 && before > tgt.lf && mult >= 0.99 && !H.TitanSlayer?.steady(tgt)) fearCheck(s, tgt, src);   // C8: a clean hit on someone already cowed may rout them
      if (tgt.boss && bossRules && tgt.lf > 0) {
        const enraged = bossRules.afterDamage(tgt, { bossRush: !!s.bossRush }); Object.assign(tgt, enraged.actor);
        for (const id of enraged.events.flatMap(ev => ev.unlocked || []).map(k => `boss_${tgt.boss}_${k}`)) if (!tgt.bossAbilityIds.includes(id)) tgt.bossAbilityIds.push(id);
        for (const ev of enraged.events) log(s, ev);
        if (tgt.boss === "gaia" && tgt.conditions?.enraged && tgt.gaiaForm === "restored") H.setGaiaForm(s, tgt, "disturbed", "Enraged: she drops the accord.");
        if (H.Tally?.is(tgt)) H.Tally.afterHit(s, tgt, before - tgt.lf, src);   // the books burn once (engine/tally.js)
      }
      // Synthetic basic-tier hits (for example an aura pulse) are not copyable techniques.
      if(inst?.tier==="basic"&&ab(inst.ability)?.tier==="basic"&&dmg>0&&tgt!==src)tgt.lastBasicHit={ability:inst.ability,source:src?.id,atOwnerTurn:tgt.ownerTurns};
      if (parachute && tgt.form?.learned) { const r = bossRules.releaseForm(tgt, { reason: "parachute" }); const hs = "sprite" in r.player, hg = "gun" in r.player; Object.assign(tgt, r.player); if (!hs) delete tgt.sprite; if (!hg) delete tgt.gun; tgt.form = null; for (const ev of r.events) log(s, ev);
        const ctx = H.formCtx(s, tgt), away = src ? [Math.sign(tgt.x - src.x), Math.sign(tgt.y - src.y)] : [0, 0];   // Golden Parachute: a free 2-tile exit, away from the hit
        for (let n = 0, x = tgt.x, y = tgt.y; n < bossRules.data.learnedForms.traits.parachuteMove && (away[0] || away[1]); n++) { x += away[0]; y += away[1]; if (!ctx.free(x, y)) break; tgt.x = x; tgt.y = y; }
        log(s, { kind: "effect", actor: tgt.id, tiles: [[tgt.x, tgt.y]], text: `${tgt.name} glides clear to (${tgt.x},${tgt.y}).` }); }
      if (bossRules?.wantsLarva && dmg > 0 && !tgt.defeated && bossRules.wantsLarva(tgt, dmg, Object.values(s.actors).filter((u) => !u.defeated && u.companion?.key === "brood_larva" && u.companion.owner === tgt.id).length)) H.spawnFormLarva(s, tgt);   // Broodmind
      const applied = dmg, remaining = tgt.form?.golden ? `${tgt.form.lf}/${tgt.form.maxLF} gold LF` : `${tgt.lf}/${tgt.maxLF}`;
      // warded: what a ward took off this hit (structured, so the map and the duel scene can show it; Muse 2026-10-10).
      log(s, { kind: "damage", actor: src ? src.id : null, target: tgt.id, at:[tgt.x,tgt.y], amount: applied, lfLost: Math.max(0, before - tgt.lf), ability: inst && inst.ability, ...(warded ? { warded, wardBroke } : {}), ...(stoneBroke ? { stoneBroke } : {}),
        damageType, text: `${opts.label || (inst ? inst.name : "Hit")} → ${tgt.name}: ${applied} LF (${remaining}) · ${C.damageTypes[damageType]?.name || damageType}.`, why: notes, edge: opts.edge });
      latchDoseBank(s, src, tgt, Math.max(0, before - tgt.lf), inst);   // Florence (F2): a ranged hit on her or a near ally banks Dose
      if (!s.preview && applied > 0 && src && !tgt.defeated && src.side !== tgt.side && !src.nigariSet && tofuHas(src, "tofu_archer", "nigari_sets") && tofuRanged(src, tgt, inst)) {   // Nigari Sets (Tofu Archer SA4b1): once a battle
        src.nigariSet = true;   // its own status (moveBudgetFor reads it), so a live moveAdd buff or slow keeps its amount, owner and length
        tgt.status.nigariSlow = { label: "Nigari-set", owner: src.id, amount: TOFU.nigariSlow, expiresAt: tgt.ownerTurns + 2 };
        log(s, { kind: "effect", actor: src.id, target: tgt.id, text: `Nigari Sets: the shot sets like curd; ${tgt.name} is Slowed ${TOFU.nigariSlow}.` });
      }
      // Spines (SA4c3, R-20261201-59/-62): melee contact with the Guard answers 2 back, once per
      // attacker per round (stamped in live resolution; every preview prices it for the AI, and previews
      // run on a clone — actions.js apply() — so the retaliation never leaks into the real battle).
      // A blow that fells the Guard answers nothing; the riposte runs the full hit() path (wards,
      // defeat, logs) with spinesRiposte set so two facing Guards cannot ping-pong forever.
      // Only a unit on the field answers (a wild force's stand-in has no body), and an inst-less hit only from beside the Guard (lodged seeds sprouting far from their owner are not contact; fix at merge, stage 1.3.584).
      if (opts.label !== "Burial" && !opts.spinesRiposte && applied > 0 && src && s.actors[src.id] && !src.defeated && tgt.lf > 0 && !tgt.defeated && src.side !== tgt.side && src.id !== tgt.id && H.hasTrait(tgt, "spines") && !inst?.gunShot && inst?.delivery !== "line" && (inst ? (inst.delivery === "contact" || inst.ability === "strike" || inst.effect === "strike") : H.dist(s, src.x, src.y, tgt.x, tgt.y) <= 1)) {   // GU5: line bow (and gunShot) is not contact for spines
        if (s.preview || (tgt.spinesHit ||= {})[src.id] !== s.round) {
          if (!s.preview) tgt.spinesHit[src.id] = s.round;
          hit(s, tgt, src, { ability: "spines", name: "Spines", concept: "thorn", delivery: "contact", damageType: "nigredo" }, 2, [`${tgt.name}'s spines answer ${src.name} for 2.`], { spinesRiposte: true });
        }
      }
      ClassRuntime?.Martial?.onDamage(s, src, tgt, Math.max(0, before - tgt.lf), classH());   // Martial Artist: fight counters, charge/feast spill
      if (src && dmg > 0 && !s.preview) { const OD = typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders; OD?.onHit(s, src, tgt, dmg, H); }   // admiration: a big shot writes the ledger
      if (inst?.holy && src && tgt !== src && dmg > 0 && !s.preview && s.rules.holy) {   // docs/holy.md: holy power struck in plain sight, so skeptics may start to believe and the strikers' side may be inspired
        const hp = ClassRuntime?.holyOf?.(src, s.rules.holy.maxStep) || { step: 0, live: true };
        // Everyone with sight of the target but the striker and the target: a skeptic who is himself struck, or who strikes, must not witness this blow (the witness step swaps that actor's object in s.actors mid-resolution, and hit() keeps writing to the old one).
        const seers = Object.values(s.actors).filter((u) => u.id !== src.id && u.id !== tgt.id && !u.defeated && H.hasSight(s, u.x, u.y, tgt.x, tgt.y)).map((u) => u.id);
        log(s, { kind: "holySmite", actor: src.id, target: tgt.id, tiles: [[tgt.x, tgt.y]], visibleTo: seers, text: `${src.name}'s ${inst.name || "blow"} strikes with holy power, and it is seen.` });
        if (hp.live) H.Inspiration?.witness(s, src, "seesSmite", src.id, { side: src.side, chance: (s.rules.inspiration?.chance?.seesSmite ?? 0.1) + s.rules.holy.holyStep * hp.step, tier: hp.step });
      }
      if (tookFor && !s.preview && src && ClassRuntime?.arctic?.mayInspire(s, tgt, aimed)) { const c = JSON.parse(JSON.stringify(s)); c.preview = true; ClassRuntime.arctic.saved(s, tgt, aimed, hit(c, c.actors[src.id], c.actors[aimed.id], inst, potency0, why, { ...opts, noRedirect: true }), classH()); }   // the Arctic Guardian (AG1, R-20261206-09): replay the hit on the ally, on a copy, unredirected, from the potency it came in with; would it have downed the ally? (dmg may be 0: a hit her ward eats whole still saved the ally)
      if (tookFor && dmg > 0 && !s.preview) { const OD = typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders; OD?.onProtect(s, tookFor, H); }   // admiration: the intercept ate it for a friend
      if (physicallyBlocked) H.Support.grant(s, tgt, "block", "physically blocking an incoming attack");
      if (before > tgt.lf) { concentrationCheck(s, tgt, before - tgt.lf); H.Instinct.painCheck(s, tgt, before - tgt.lf); H.Interact?.eggHit(s, tgt, before - tgt.lf, H); }   // after the damage line: a hit that gets through tests focus (a fully warded one does not)
      if (src && tgt.summon?.pact && src.id === tgt.summon.pact.owner && src.id !== tgt.id && tgt.lf < before && !tgt.defeated && s.pactActive?.line === tgt.summon.pact.line) {
        const pl = tgt.summon.pact.line; s.pactActive = null; tgt.defeated = true; tgt.defeatedBy = src.id;
        (s.pactCodes ||= []).push({ type: "pactBreach", line: pl, kind: "friendly-fire" });
        log(s, { kind: "summon", actor: tgt.id, text: `${tgt.name} storms home: struck by its own caller. The pact is BROKEN.` });
      }
      if (dmg > 0 || warded > 0) H.fruitAfterHit?.(s, src, tgt, damageType, inst, { dmg, warded, wardHide });   // Sinkerfruit (respec S2a, S1b): Ripe Coilfruit answers an impact hit; the hide and the borrowed move earn feats
      const civilianHarm = !s.preview && src?.id === "player" && tgt.side === "civilian" && tgt.eventRole !== "warrant" && before > tgt.lf   // LI4: an agent who came for you is no civilian
        ? { round: s.round, targetId: tgt.id, targeted: inst?.courtTarget === tgt.id, killed: false }
        : null;
      if (civilianHarm) { ((s.cls ||= {}).civilianHarm ||= []).push(civilianHarm); H.Rep?.noteDeed?.(s, "civilianHarm", { actor: src, target: tgt, why: `${tgt.name} was hurt in the fight.` }); }
      if (!s.preview && src && src.side === "player" && tgt.side === "player" && src.id !== tgt.id && before > tgt.lf) H.Rep?.noteDeed?.(s, "betrayal", { actor: src, target: tgt, why: `${src.name} turned on ${tgt.name}.` });
      if (tgt.kind === "asset" && tgt.lf <= 0 && !tgt.defeated) {   // Investor IV1: a destroyed ledger closes; nobody died, so no loot, grief or body
        const L = typeof module === "object" && module.exports ? require("../investor/ledger.js") : globalThis.ConceptCombatInvestorLedger;
        L.closeLedger(s, tgt, { ...H, log }, `${tgt.name} is destroyed.`, "destroyed");
      }
      const lethal = tgt.lf <= 0 && !tgt.defeated;
      if (lethal && !gentleSpare(s, src, tgt) && !doNoHarmSpare(s, src, tgt, before) && !restraintSpare(s, src, tgt) && !H.States?.beforeDefeat(s, tgt, classH()) && !H.transmigrate?.(s, tgt) && !TandemAnswer()?.keepUp(s, tgt) && !(!opts.bleedOut && TandemAnswer()?.offer(s, tgt, src, log))) {   // the Tamer wakes in his vessel   // Bonds: The Retinue Rises   // Martial Artist: zenkai survival (Mala, 2026-10-22)
        tgt.defeated = true; delete tgt.status.playingDead; tgt.defeatedBy = opts.label !== "Burial" && src && src.id !== tgt.id ? src.id : null; for (const e of (H.Sealing?.onSealerDown?.(s, tgt) || [])) log(s, { kind: "seal", actor: e.foe, text: e.text });   // the killer, for the corpse (ritual burial; revenge later)   // W2.3: a dead sealer's binds drop
        if (civilianHarm) civilianHarm.killed = true;
        if (tgt.defeatedBy && !s.preview && s.actors[tgt.defeatedBy]?.side === "player" && (tgt.traits || []).some((t) => (t?.id || t) === "divine") && !(s.cls ||= {}).divineFell) { s.cls.divineFell = true; H.Rep?.addRep(s, "divinity", -5, `${tgt.name} was of the gods.`); }   // Divine DV1: the gods watch, once a battle
        H.pactLeave(s, tgt);   // a pact summon falls: downed, no standing; kill the caller: the call ends
        { const Spirit = (typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit) || null; if (!H.Kaipo?.is(tgt)) Spirit?.onDeath?.(s, tgt, src && src.id !== tgt.id ? src.id : null, H); }   // group spirit: a fallen leader shocks now (SPIRIT-ORDER SPEC)
        { const OD = typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders; if (!H.Kaipo?.is(tgt)) OD?.onDeath(s, tgt, H); }   // admiration: first falls, adjacent losses, ordered falls
        { const Law = (typeof module === "object" && module.exports ? require("../law/law.js") : globalThis.ConceptCombatLaw) || null; Law?.onBearerFelled?.(s, H, tgt, src); }   // Bearer Law BL2: a felled Commandment bearer passes a borne law to the feller
        if (tgt.form?.golden) { delete tgt.form.golden; log(s, { kind: "form", target: tgt.id, text: `${tgt.name}'s gold falls away: defeat strips the form.`, why: ["EM1: gold is a form you visit — the knocked-out renders base."] }); }   // EM1 defeat-revert
        if (tgt.possessedByCourt) H.courtVesselFell?.(s, tgt);   // the body dies as itself; the court steps out
        ClassRuntime?.Martial?.onDefeat(s, tgt, classH());   // Martial Artist: an ally's fall in her sight is rage
        if (tgt.boss === "worldGoddess") H.courtGoddessFell?.(s);
        { const tamer = tgt.beast?.owner && s.actors[tgt.beast.owner]; if (tamer?.vessel === tgt.id) { tamer.vessel = null;   // the Tamer's mark fizzles (engine/tamer.js)
          log(s, { kind: "vessel", actor: tamer.id, target: tgt.id, fizzled: true, text: `${tamer.name}'s vessel falls: the mark fizzles, and his fear comes back.`, why: ["Unmarked, his next fall is his last, unless he tames and marks another."] }); } }
        // A sin against Gaia (engine/land.js), unless a communed plant did it: two of her own fighting is siblings
        // scrapping, so the best answer to a communer is to commune in defense (Mala, 2026-10-14).
        if (tgt.communed && src && src.side !== tgt.side && !src.communed) H.landWound(s, src, "communedKilled", 1, [[tgt.x, tgt.y]]);
        if (tgt.side === "player" && tgt.id === (s.modeSetup?.hero || "player")) heroFell(s, tgt);   // allies may lose heart
        if (tgt.id === (s.modeSetup?.hero || "player")) (s.dreamRecent ||= {}).heroFell = true;   // ambient dreams hear the hero fall
        if (Parley && Parley.isImmortal(tgt)) tgt.knockedOut = true;   // Immortal (Mala, 2026-10-08): knocked out, never killed
        if (H.Dispatch) H.Dispatch.onDefeat(s, H, tgt);
        H.Cryptobiosphere?.onDefeat?.(s, tgt, src);   // CB2: earth-unit wound, no XP/loot
        log(s, { kind: "defeat", target: tgt.id, text: tgt.knockedOut ? `${tgt.name} is knocked out. Immortal: down, not dead.` : `${tgt.name} is defeated.` });
        // The defeat event records the fallen ally for every damage source.
        H.broodBeadDrop(s, tgt, src);                                               // a Brood Mite felled after its mother: a 5% bead
        H.riseOnDeath(s, tgt);                                                      // rules.risesOnDeath: a Pharaoh's Mummy
        tryDeathDoor(s, tgt);                                                       // summons: an unbidden defender may arrive
        if (tgt.boss && s.vignette && bossRules?.dropOrb) { s.vignette.bossOrb = bossRules.dropOrb(tgt); log(s,{kind:"bossReward",actor:tgt.id,text:`${bossRules.data.orbs[s.vignette.bossOrb]?.name || "A boss orb"} falls from ${tgt.name}.`}); }
        // The Brain Chip (docs/brain-chip.md): one falls from an AGI defeated after it transcended; a climbing one drops nothing.
        if (tgt.character === "agi" && tgt.takeoff?.transcended) { s.brainChips = (s.brainChips || 0) + 1; log(s, { kind: "brainChip", actor: tgt.id, tiles: [[tgt.x, tgt.y]], text: `The Brain Chip falls from ${tgt.name}.`, why: ["It transcended before it fell. The chip is kept if this battle is won."] }); }
        const installer = src?.states?.unmasked && src.states.marked && s.actors[src.states.marked.by];
        if (installer && installer.id !== tgt.id && src.id !== tgt.id) { tgt.defeatCreditBy = installer.id; tgt.defeatCreditSide = installer.side; }
        lootDrop(s, tgt.defeatCreditBy ? installer : src, tgt);   // loot v1: the fallen may drop consumables (killer's hands or the ground)
        if (tgt.summon?.order) { tgt.summon.order = null; tgt.summon.holdPosition = false; log(s, { kind: "summonOrder", actor: tgt.id, text: `${tgt.name}'s committed ultimate is cancelled because the summon fell before its next turn.` }); }
        if (tgt.dream?.key) recordMirrorEvent(s, { kind: "dream", monster: tgt.dream.key, via: "defeat" });
        s.barriers = s.barriers.filter((b) => b.owner !== tgt.id);
        clearMaze(s, tgt);   // C1: the caster's defeat clears its maze
        releaseOwnedStatuses(s, tgt);
        for (const ev of s.scheduled.filter((e) => e.owner === tgt.id)) log(s, { kind: "cancel", text: `${tgt.name}'s pending ${ev.inst.name} is cancelled (its owner fell).` });
        s.scheduled = s.scheduled.filter((e) => e.owner !== tgt.id);
        checkOutcome(s);
      } else if (lethal && s.tandemSigils) {
        // RT4: a spare or transmigration may leave a survivor after the loss check. An offered Answer is still undecided.
        summonRules.Trial.afterHarm(s, tgt, log);
      }
      if (tgt.defeated && src && tgt.kind !== "asset") H.fruitKilled?.(s, src, tgt, inst);   // Sinkerfruit (respec S1b): a kill the engine let stand, with the borrowed move
      if (src && tgt && src.id !== tgt.id && s.actors[src.id]) H.mysteryAttacked?.(s, tgt, src, before - tgt.lf);   // MCR-02: springs only after the damage/survival/defeat decision is final (defeated victims don't spring)
      for (const u of sharedVictims) if (u.lf <= 0 && !u.defeated) {
        u.defeated = true; H.pactLeave(s, u); delete u.status.playingDead; if (Parley && Parley.isImmortal(u)) u.knockedOut = true; log(s, { kind: "defeat", target: u.id, text: `${u.name} is ${u.knockedOut ? "knocked out" : "defeated"} through ${lashed ? "Make Fast" : "Shared Burden"}.` });
        { const Spirit = (typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit) || null; Spirit?.onDeath?.(s, u, null, H); }   // group spirit: killerless death still shocks a leaderless side
        { const OD = typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders; OD?.onDeath(s, u, H); }
        lootDrop(s, null, u);   // killerless death: ground delivery only
        s.barriers = s.barriers.filter(b => b.owner !== u.id);
        clearMaze(s, u);   // C1: the shared-burden dead lose their mazes too
        releaseOwnedStatuses(s, u);
      }
      // Exposed detonates a mark early at half strength (Muse-2 interactions): the opening spends the threshold before it matures.
      const exposedMark = tgt.status.exposed && src?.id !== (tgt.status.exposed.by ?? tgt.status.exposed.owner), crossedHalf = before >= tgt.maxLF * 0.5 && tgt.lf < tgt.maxLF * 0.5;
      if(tgt.status.tippingPoint&&!tgt.defeated&&(crossedHalf||inst?.concept==="resonance"||exposedMark)){
        const mark=tgt.status.tippingPoint;tgt.status.tippingPoint=null;
        const half = exposedMark && !crossedHalf && inst?.concept !== "resonance", potency = half ? Math.max(1, Math.ceil(mark.potency / 2)) : mark.potency;
        log(s,{kind:"trigger",actor:mark.owner,target:tgt.id,text:`Tipping Point crosses on ${tgt.name}; the conditional strike resolves now${half ? " at half strength" : ""}.`,why:[crossedHalf?"LF crossed below half after this hit.":inst?.concept==="resonance"?"Resonance deliberately triggers the armed condition before the target falls below half.":"Exposed: the opening spends the mark early, before it matures."]});
        hit(s,s.actors[mark.owner],tgt,{ability:"tippingPoint",name:"Tipping Point",concept:"threshold",delivery:"routed",damageType:"albedo",tier:"refined"},potency,["The visible threshold mark triggered."]);
      }
      if (gl?.strip.length) for (const k of gl.strip) tgt.status[k] = null;
      if (H.monsterOf(inst) || tgt.status?.infected) H.monsterRider(s, src, tgt, inst, before);   // the classic monsters' named attacks and infection
      if (ClassRuntime) ClassRuntime.afterHit(s, src, tgt, inst, before - tgt.lf, classH());   // ClassRuntime
      { const L = (typeof module === "object" && module.exports ? (() => { try { return require("../investor/ledger.js"); } catch { return null; } })() : globalThis.ConceptCombatInvestorLedger); if (L && before > tgt.lf) L.onHit(s, src, tgt, inst, before - tgt.lf, H); }   // Investor IV1: Pruning strips 2 capital once a round
      H.States?.afterHit(s, src, tgt, inst, before - tgt.lf, damageType);   // States: triggers, hurt breakers, hit clocks
      H.Exposure.hit(s, src, tgt, inst, before - tgt.lf);   // Exposure: repeated shots on one body
      { const edge = tgt.maxLF * (s.rules.inspiration?.nearDeathBelow ?? 0); if (tgt.lf > 0 && tgt.lf <= edge && before > edge) H.Inspiration.roll(s, tgt, "nearDeath"); }   // Inspiration: on the verge of death
      if (tgt.boss === "gaia" && !s.gaiaRescueRolled && tgt.lf > 0 && before > tgt.maxLF * 0.5 && tgt.lf <= tgt.maxLF * 0.5) H.Longtermism?.gaiaRescue(s, tgt);   // the rescue: one roll as she crosses half life
      if (Auras) Auras.afterHit(s, src, tgt, before - tgt.lf, auraH(), inst);   // Auras: Release loads
      if(tgt.status.attention&&inst&&["deception","resonance"].includes(inst.concept)){tgt.status.attention=null;edgeUsed(s,inst.concept==="deception"?"opp-feint-breaks-focus":"opp-resonance-breaks-focus");log(s,{kind:"effect",actor:src?.id,target:tgt.id,text:`${src?.name||"The hit"} breaks ${tgt.name}'s Focus with ${inst.concept==="deception"?"a Feint":"a resonance pulse"}.`});}
      const dealtLf = before - tgt.lf; if (!s.preview && dealtLf > 0 && src && !src.preview) src.bestHit = Math.max(src.bestHit || 0, dealtLf);   // CF1: one-more-blow confidence
      H.Presence?.noteLf(s, H, src?.id, dealtLf); if (!s.preview) H.RivalAims?.noteHit?.(s, src, tgt); { const brk = H.Sealing?.smashHook?.(s, tgt, dealtLf); if (brk) log(s, { kind: "seal", actor: brk.foe, text: brk.text }); }   // W2.1: the presenter's hands stay clean or the path shatters   // W2.3: smashing a sealed foe breaks it out (it eats the vessel)
      if (inst?.aimZone && !s.preview) H.Injury?.wound(s, src, tgt, inst.aimZone, "called");   // a called shot that lands wounds its zone, whatever the damage (negations exit above)
      if (!s.preview) H.Injury?.overflow(s, src, tgt, dealtLf, inst?.aimZone || null);
      summonRules?.Tandem?.afterHit(s, src, tgt, dealtLf, opts, log, (u, by) => hit(s, by && s.actors[by.id] ? by : null, u, null, 0, ["The echo of its tandem's wound."], { label: "Echo", bleedOut: true }));   // Tandem T2b: a lent tile; a close tandem's echo
      if (!s.preview && !opts?.bleedOut && Vows) { const dp = Vows.tryDazing(s, src, tgt, inst, dealtLf, { log, preHitHostile }); if (dp) addStun(s, src, tgt, dp); }   // Stunning Restraint: the central post-hit rider — one 30-AP stun attempt on a qualifying hit
      if (!s.preview && !opts?.bleedOut && Vows?.tryTaint) { const tp = Vows.tryTaint(s, src, tgt, inst, dealtLf, {}); if (tp) { const p0 = tgt.status?.poison; if (p0 && p0.turnsLeft > 0 && p0.label !== tp.poison.label) { if (p0.turnsLeft < tp.poison.maxTurns) { p0.turnsLeft = tp.poison.maxTurns; log(s, { kind: "poison", actor: src.id, target: tgt.id, tiles: [[tgt.x, tgt.y]], turns: p0.turnsLeft, text: `A tainted blade keeps ${tgt.name}'s ${p0.label} alive: ${p0.turnsLeft} turns.`, why: ["Tainted Blade never replaces a poison of another kind; it only keeps it going."] }); } } else applyPoison(s, tgt, tp, src.id, "tainted"); } }   // IR2 Tainted Blade: a live poison of another kind is kept (own pass)   // Stunning Restraint: the central post-hit rider — one 30-AP stun attempt on a qualifying hit
      return dealtLf;
    }
    function applyFall(s, source, target, fromHeight, toHeight, half = false, cause = "shoved") {
      if (target.form?.golden) { log(s, { kind: "resist", actor: source?.id || null, target: target.id, text: `${target.name} hovers beyond the fall.`, why: ["The Integrated Self ignores falls and terrain height."] }); return; }
      const drop = fromHeight - toHeight;
      if (drop <= 0) return;
      reconcileFields(s, target);   // living tiles L3: they are over the landing tile already, so moss softens a fall onto it, never one off it
      if (drop === 1) { log(s, { kind: "fall", actor: target.id, text: `${target.name} stumbles down one level.`, why: ["A one-level drop causes no fall damage."] }); return; }
      if ((target.passives?.humbleGift || 0) > (target.humbleFallsNegated || 0)) {   // J5 Breakfall: the humble soul catches its bearer, gift-many falls a battle
        target.humbleFallsNegated = (target.humbleFallsNegated || 0) + 1;
        log(s, { kind: "fall", actor: target.id, text: `${target.name} falls ${drop} levels and lands on their feet, unhurt.`, why: [`Breakfall ${target.humbleFallsNegated} of ${target.passives.humbleGift}: a humble soul breaks its bearer's fall.`] });
        return;
      }
      const full = (drop - 1) * s.rules.fallDamagePerLevel;
      const fallMul = (target.passives?.fallDamageMul || 1) * (H.ClassRuntime?.aeroForce?.(target) === "weight" ? 0 : 1) * (H.hasTrait(target, "atlasBones") ? 0 : 1), baseDamage = half ? full / 2 : full, damage = baseDamage * fallMul;   // Four Forces Weight: near weightless, no fall damage; Atlas Bones: travel never costs blood (anime batch — the stagger still lands)
      log(s, { kind: "fall", actor: target.id, text: `${target.name} falls ${drop} levels${half ? " in a controlled jump" : " after being " + cause}; ${roundFn(s)(damage)} LF${!half ? " and staggered" : ""}.`, why: [`Drop ${drop}: ${baseDamage} LF${half ? " halved by the Jump action" : ""}${fallMul !== 1 ? `, then ×${fallMul} from equipped gear` : ""}. Fall damage is Nigredo · impact.`] });
      hit(s, source || target, target, null, damage, [`${half ? "Controlled jump" : "Forced fall"} from height ${fromHeight} to ${toHeight}.`], { label: "Fall", damageType: "nigredo" });
      if (!half && !target.defeated && !H.eatShock(s, target, "stagger")) target.status.stagger = { label: "Stagger", owner: target.id, expiresAt: target.ownerTurns + H.staggerTurns(target) };
      if (!half && !target.defeated && target.id === (s.modeSetup?.hero || "player")) (s.dreamRecent ||= {}).heroStaggered = true;   // ambient dreams hear the hero stagger
    }
    function applyEntryEffects(s, source, target, x, y, cause = "enters", from = null) {
      H.Contracts?.moved(s,target,x,y);
      // A step breaks a chant whatever carries the unit (a flyer's or a golden form's early return below used to keep it).
      const capture = H.Rites.capture(target);
      if (capture) {   // C18: the channeler must hold still; Perfect Concentration may shift one tile a turn on its own feet
        const steps = H.hasTrait(target, "perfectConcentration") && source === target && cause === "enters" ? s.rules.concentration?.perfect?.ritualSteps || 0 : 0;
        const used = capture.stepTurn === target.ownerTurns ? capture.steps : 0;
        if (steps && used < steps) {
          H.Rites.setCapture(target, { ...capture, stepTurn: target.ownerTurns, steps: used + 1 });
          log(s, { kind: "ritual", actor: target.id, tiles: [[x, y]], text: `${target.name} shifts a step and the chant does not waver (Perfect Concentration).` });
        } else endRitual(s, target, "moved");
      }
      if (target.dance?.form === "flame" && target.dance.role === "keeper") H.FireDance?.breakDance(s, target, "The keeper moved.");   // Fire Dance D1 (§Design 3): the keeper stays put
      if (target.dance?.form === "lava") H.FireDance?.onMoved(s, target);   // Fire Dance D2: a link leaving adjacency breaks the ring
      eatMushroom(s, target, x, y);                                            // true forms: Zherm's Sporefall
      if (target.form?.golden || (cause === "enters" && H.DragonMoves?.hovering(target))) return;
      if (target.form?.worn) { const [first, ...rest] = H.Colossus.entered(s, target, x, y, from); [x, y] = first; for (const [tx, ty] of rest) { springTraps(s, source, target, tx, ty); if (target.defeated) return; } }   // the Somatic Colossus: every tile it comes onto counts, and the worst ground hurts it once
      if (ClassRuntime && ClassRuntime.onEntry(s, target, x, y, cause, H.waterAt(s, x, y), classH())) return;   // ClassRuntime: flyers pass over hazards; knocked into water = grounded
      springTraps(s, source, target, x, y); if (target.defeated) return;
      reconcileFields(s, target); dragFoe(s, target);   // living tiles L3: the ground under a new arrival acts at once
      if (s.terrainEffects?.length && H.KaijuMoves?.crawl(s, target, cause, from)) return;
      const terrain = tileAt(s, x, y);
      const fold = H.foldAt ? H.foldAt(s, x, y) : null;   // Folding: paper muffles the hazard, and feet wear the paper
      if (fold && !target.defeated) { fold.protection -= 2;
        if (fold.protection <= 0) { s.barriers = s.barriers.filter((b) => b !== fold); log(s, { kind: "effect", actor: target.id, tiles: [[x, y]], text: `${target.name} ${cause} the paper crossing at (${x},${y}): it tears underfoot.`, why: ["Every crossing wears the paper; this one wore through."] }); }
        else log(s, { kind: "effect", actor: target.id, tiles: [[x, y]], text: `${target.name} ${cause} the paper crossing at (${x},${y}): the hazard is muffled (${fold.protection} paper left).`, why: ["Paper over rough ground muffles entry hazards and costs 1 move point a tile."] });
      }
      if (terrain.hazard > 0 && !target.defeated && !fold) {
        if((s.treeBraces||[]).some(b=>b.x===x&&b.y===y&&s.actors[b.owner]?.ownerTurns<b.expiresAt)){
          log(s,{kind:"posture",actor:source?.id||target.id,target:target.id,tiles:[[x,y]],text:`${terrain.name} hazard is suppressed by the Arborist's tree brace.`,why:["The brace affects the shared tree edge only and lasts only as long as its Shield Wall."]});if (!H.States?.relicClaim?.(s, target)) syncPickup(s,target);return;
        }
        if (target.passives?.hazardImmune) {
          log(s, { kind: "resist", actor: target.id, target: target.id, tiles: [[x, y]], text: `${target.name} is immune to the ${terrain.name} entry hazard.`, why: ["Hazard immunity prevents this terrain-entry hit."] });
          if (!H.States?.relicClaim?.(s, target)) syncPickup(s, target); return;
        }
        log(s, { kind: "terrain", actor: source?.id || target.id, target: target.id, tiles: [[x, y]], text: `${target.name} ${cause} ${terrain.name} at (${x},${y}): ${terrain.hazard} LF hazard.`, why: [`Entry hazard is a ${terrain.hazard} LF Nigredo · impact event.`] });
        hit(s, source || target, target, null, terrain.hazard, [`${terrain.name} entry hazard.`], { label: terrain.name + " hazard", damageType: "nigredo" });
      }
      const growthIndex=(s.growthMarks||[]).findIndex(m=>m.x===x&&m.y===y&&m.side===target.side&&m.owner!==target.id&&!target.defeated);
      if(growthIndex>=0){
        const mark=s.growthMarks.splice(growthIndex,1)[0],before=target.lf;
        target.lf=Math.min(target.maxLF,target.lf+mark.heal);
        log(s,{kind:"posture",actor:mark.owner,target:target.id,tiles:[[x,y]],text:`${target.name} gathers the Gardener’s growth mark and restores ${target.lf-before} LF.`,why:[`The mark restores up to ${mark.heal} LF to the first ally other than the Gardener who enters this adjacent soil.`]});
      }
      const thorn = (s.terrainEffects || []).find(e => e.kind === "thorn" && e.tiles?.some(([tx, ty]) => tx === x && ty === y) && s.actors[e.owner]?.ownerTurns < e.expiresAt && s.actors[e.owner]?.side !== target.side && !target.defeated);
      if (thorn) {
        const label = thorn.label || "Thorn growth", noun = label === "Thorn growth" ? "Thorns" : label;
        log(s, { kind: "terrain", actor: thorn.owner, target: target.id, tiles: [[x, y]], text: `${target.name} ${cause} ${label.charAt(0).toLowerCase() + label.slice(1)} at (${x},${y}): ${thorn.dmg} LF hazard.`, why: [`${noun} wound enemies that enter.`, ...(thorn.slow ? ["Snared: half movement until it clears."] : [])] });
        hit(s, s.actors[thorn.owner] || null, target, { name: label, concept: "thorn", delivery: "placed", damageType: "nigredo", ability: "thornEntry" }, thorn.dmg, [`${target.name} is caught by ${label.charAt(0).toLowerCase() + label.slice(1)}.`], { label });
        if (thorn.slow && !target.defeated) target.status.slowStart = { label: "Thorn-snared", owner: thorn.owner, expiresAt: target.ownerTurns + 1 };
      }
      if(source?.id === target.id && H.waterAt(s,x,y)){target.waterContact=H.key(x,y);target.waterDepth=H.surfaceAt(s,x,y)==="~"?"deep":"shallow";}
      refreshDrowning(s, target, `steps into water at (${x},${y})`, source?.id !== target.id);
      if (!H.States?.relicClaim?.(s, target)) syncPickup(s, target);   // Treasure Hunter (TH1): a hunter who ends a step (or a shove) on a pickup takes it as treasure instead (states.js relicClaim)
    }

    // A line delivery travelling from src to the tiles in `pts` (excluding src tile). Returns the index where it stopped, or -1.
    function lineStop(s, src, pts) {
      for (let i = 1; i < pts.length; i++) {
        const [gx,gy]=pts[i],garden=(s.terrainEffects||[]).find(e=>e.kind==="rainGarden"&&e.tiles.includes(key(gx,gy))&&(e.remaining?.[key(gx,gy)]||0)>0&&s.actors[e.owner]?.side!==src.side&&s.actors[e.owner]?.ownerTurns<e.expiresAt);
        if(garden){garden.remaining[key(gx,gy)]--;log(s,{kind:"terrain",actor:garden.owner,tiles:[[gx,gy]],text:`Rain Garden at (${gx},${gy}) absorbs this line delivery and spends its tile's charge.`,why:["The planted basin absorbs one opposing line per tile; it does not stop field deliveries."]});return i;}
        const pasted=(s.terrainEffects||[]).find(e=>e.kind==="pastedFragment"&&e.fragment?.kind==="absorbOneLine"&&e.tiles?.some(t=>t[0]===gx&&t[1]===gy)&&s.actors[e.owner]?.side!==src.side&&s.actors[e.owner]?.ownerTurns<e.expiresAt);
        if(pasted){s.terrainEffects=s.terrainEffects.filter(e=>e!==pasted);log(s,{kind:"negate",actor:src.id,tiles:[[gx,gy]],text:`${src.name}'s line is absorbed by the pasted basin at (${gx},${gy}); the fragment is spent.`,why:["The Collage fragment carries exactly one line-absorption charge."]});return i;}
        const b = barrierAt(s, pts[i][0], pts[i][1]);
        if (b?.linePassable || b?.coverFraction > 0 || b?.rushed) continue;   // a rushed wall slows the line, it does not stop it (resolve.js)
        if (b && (s.rules.barriersBlockOwnSide || s.actors[b.owner].side !== src.side)) return i;
      }
      return -1;
    }
    function negateAtBarrier(s, src, inst, b, potency) {
      const owner = s.actors[b.owner]; const edge = findOpp("barrier", inst.concept, "negates", "line");
      if (b.absorbsLine) {
        const swaleEdge = findOpp("swale", inst.concept, "negates", "line");
        s.barriers = s.barriers.filter((x) => x !== b);
        if (swaleEdge) edgeUsed(s, swaleEdge.id);
        if (owner) ClassRuntime?.marine?.absorbed(s, owner, src, inst, b, H);   // Field Protocol (Marine Chemist MC1): the trait pays its bearer, whoever it is
        if (owner?.character === "bear_anchor" && !owner.defeated && b.concept === "swale" &&
            inst.delivery === "line" && H.waveFoe(s, owner, src)) {
          H.Inspiration.cash(s, owner, "Backwash!");
          H.drawOneTile(s, owner, src, b.x, b.y);
        }
        log(s, { kind: "negate", actor: src.id, text: `${inst.name} is absorbed by ${owner.name}'s Bioswale at (${b.x},${b.y}); the basin is spent.`, why: [`The swale absorbs exactly one opposing line delivery crossing its tile${swaleEdge ? ` [${swaleEdge.id}]` : ""}; it does not stop movement or routed delivery.`], edge: swaleEdge?.id });
        if (b.returnFraction > 0 && !src.defeated) hit(s, owner, src, null, potency * b.returnFraction,
          [`Overflow Channel redirects ${Math.round(b.returnFraction * 100)}% of the absorbed delivery back to its source.`], { returnFire: true, label: "Overflow Return", damageType: inst.damageType });
        const preview = Postures?.resolve({ character: owner.character, concept: "swale", ability: "bioswale", event: "swaleAbsorbed",
          eligible: DIRS.map(([dx,dy]) => ({x:b.x+dx,y:b.y+dy,value:inside(s,b.x+dx,b.y+dy)?s.arena.map[b.y+dy][b.x+dx]:null,
            soil:inside(s,b.x+dx,b.y+dy)&&(C.tiles[s.arena.map[b.y+dy][b.x+dx]]?.tags||[]).includes("soil"),
            empty:inside(s,b.x+dx,b.y+dy)&&!actorAt(s,b.x+dx,b.y+dy)&&!barrierAt(s,b.x+dx,b.y+dy)&&!s.arena.objects?.some(o=>o.x===b.x+dx&&o.y===b.y+dy)})) });
        if(preview){s.barriers.push({id:"m"+(++s.seq),owner:owner.id,x:preview.tile[0],y:preview.tile[1],duration:2,expiresAt:owner.ownerTurns+2,concept:"mulch",passiveGround:true});
          log(s,{kind:"posture",actor:owner.id,tiles:[preview.tile],text:preview.log,why:["This is a movement-cost change only; it adds no damage or ΦF."]});}
        return;
      }
      edgeUsed(s, edge.id);
      const why = [`Barrier negates line deliveries that cross its tile [${edge.id}].`];
      b.protection -= potency;
      if (b.protection <= 0) { why.push(`The impact (${roundFn(s)(potency)}) exceeds its protection: the wall breaks, but the delivery is still stopped.`); s.barriers = s.barriers.filter((x) => x !== b); }
      else why.push(`Wall protection ${roundFn(s)(b.protection + potency)} → ${roundFn(s)(b.protection)}.`);
      log(s, { kind: "negate", actor: src.id, cause: "barrier", at: [b.x, b.y], ability: inst.ability || null, delivery: inst.delivery, barrierOwner: owner.id, text: `${inst.name} stops at ${owner.name}'s Shield Wall (${b.x},${b.y}).`, why, edge: edge.id });
      const comp = compositionEdge(owner);
      const compDeflect = comp?.op.kind === "enableEdge" ? C.opposition.find((e) => e.id === comp.op.edge) : null;
      const compositionFraction = compDeflect?.op.fraction || 0;
      const counterFraction = Math.max(compositionFraction, b.counterFraction || 0);
      if (counterFraction > 0 && !owner.defeated) {
        if (comp?.op.kind === "enableEdge") {
        chargeUltimate(s, owner, owner.primary, `The ${conceptName(owner.primary)} + ${conceptName(owner.secondary)} composition deflects a line delivery.`, s.rules.ultimateChargePairBonus);
          const d = C.opposition.find((e) => e.id === comp.op.edge); edgeUsed(s, d.id); edgeUsed(s, comp.id);
        }
        const source = comp?.op.kind === "enableEdge" ? `${conceptName(owner.primary)} + ${conceptName(owner.secondary)} composition [${comp.id}]` : "Thorned Wall lens";
        const behind = shooterCover(s, src, owner.x, owner.y);   // return fire meets the shooter's own cover
        hit(s, owner, src, null, potency * counterFraction * (1 - behind), [`${source} returns ${Math.round(counterFraction * 100)}% of the stopped delivery to its source.`, ...(behind ? [`${src.name}'s cover takes ${Math.round(behind * 100)}% of it.`] : [])],
          { returnFire: true, label: `Deflected ${inst.name}`, edge: comp?.op.kind === "enableEdge" ? comp.op.edge : undefined, damageType: inst.damageType });
      } else if (comp && comp.op.kind === "storeImpact" && !owner.defeated) {
        chargeUltimate(s, owner, owner.primary, `The ${conceptName(owner.primary)} + ${conceptName(owner.secondary)} composition stores an intercepted impact.`, s.rules.ultimateChargePairBonus);
        edgeUsed(s, comp.id);
        schedule(s, { owner: owner.id, trigger: { type: "turnStart", actor: src.id },
          inst: { name: "Stored Impact", ability: null, concept: "elasticity", delivery: "release", potency: potency * comp.op.fraction, targets: [src.id], edge: comp.id } });
        log(s, { kind: "schedule", actor: owner.id, text: `${owner.name}'s wall stores the impact: ${Math.round(comp.op.fraction * 100)}% will release onto ${src.name} at the start of ${src.name}'s next turn.`,
          why: [`${conceptName(owner.primary)} primary + ${conceptName(owner.secondary)} secondary [${comp.id}]: stores instead of deflecting (the reversed pair behaves differently).`], edge: comp.id });
      }
    }
    // Per-target opposition checks: membrane and parry. Returns { potency, why, stop }.
    function targetInteractions(s, src, tgt, inst, potency) {
      const why = [];
      if (inst && !inst.directHit && s.film?.kind === "banquet") inst = { ...inst, directHit: true };   // the Chef's table is sealed: no Membrane filters and no parry catches inside (this runs before hit())
      const mem = tgt.status.membrane;
      if (mem) {
        if (inst.directHit) why.push("Direct hit: too unpredictable for Membrane to filter; it holds.");
        else if (inst.delivery === "line") {
          const e = findOpp("selectivity", inst.concept, "negates", "line");
          if (e && mem.rushed) { edgeUsed(s, e.id); potency *= 1 - mem.rushed; why.push(`${tgt.name}'s rushed Membrane filters ${Math.round(mem.rushed * 100)}% of this ${conceptName(inst.concept)} line [${e.id}].`); }
          else if (e) { edgeUsed(s, e.id); return { stop: true, why: [`${tgt.name}'s Membrane filters out line deliveries of ${conceptName(inst.concept)} [${e.id}].`], edge: e.id }; }
          why.push(`Membrane has no authored edge against ${conceptName(inst.concept)}: unknown, so no effect.`);
        } else if (!inst.directHit && inst.delivery === "field") {
          const e = findOpp("selectivity", inst.concept, "enhances", "field");
          if (e) { edgeUsed(s, e.id); potency *= e.op.factor; tgt.status.membrane = null; why.push(`Membrane carries the wave inward ×${e.op.factor} and ruptures [${e.id}].`); }
        }
      }
      const p = tgt.status.parry;
      if (p) {
        const pn = p.name || "Rebound";   // any parry by its own name (merge spec H3a: Read the Charge); a parry staged without one is Rebound
        const attentionLocked = ((tgt.lastTechniqueConcept === "focus" || tgt.focus?.earned) && tgt.focus && tgt.focus.target !== src?.id)||(tgt.status.attention&&tgt.status.attention.target!==src?.id);
        if(inst.ignoreParry){why.push(`Undivided Attention reads through ${pn}; parry is bypassed.`);return {potency,why,stop:false};}
        if(inst.directHit){why.push(`Direct hit: too unpredictable to catch; ${pn} cannot trigger.`);return {potency,why,stop:false};}
        if (inst.quickened) { why.push(`Quickened (${inst.quickened}) leaves no reaction window; ${pn} cannot trigger.`); return { potency, why, stop: false }; }
        const caught = p.catches.includes(inst.delivery);
        const disrupt = inst.concept && findOpp(inst.concept, "barrier", "disrupts", inst.delivery);
        const bypass = inst.concept && findOpp(inst.concept, "barrier", "bypasses", inst.delivery, "ignoreParry");
        if (disrupt && caught) {
          edgeUsed(s, disrupt.id); tgt.status.parry = null;
          why.push(`${conceptName(inst.concept)} disrupts ${pn} [${disrupt.id}]: the parry is spent and the hit lands in full.`);
        } else if (!caught) {
          if (bypass) { edgeUsed(s, bypass.id); why.push(`${pn} is armed but ${inst.delivery} delivery bypasses it [${bypass.id}]; the parry stays armed.`); }
          else why.push(`${pn} only catches ${p.catches.join("/")} hits; this is ${inst.delivery}.`);
        } else if (attentionLocked) {
          why.push(`Focus keeps ${tgt.name}'s reaction on ${s.actors[tgt.focus.target]?.name || "the attended target"}; this attack comes from someone else.`);
        } else if (tgt.reaction <= 0 && !p.reacted) {
          why.push(`${pn} is armed, but this round's reaction is already spent.`);
        } else {
          if (!p.reacted) tgt.reaction -= 1; tgt.status.parry = null;   // armed as a reaction: that reaction already paid
          if (p.rushed) {   // a rushed Rebound catches its share; the rest lands
            log(s, { kind: "parry", actor: tgt.id, target: tgt.id, attacker: src?.id || null, ability: inst.ability || null, delivery: inst.delivery, at: [tgt.x, tgt.y], rushed: true, text: `${tgt.name}'s rushed ${pn} catches ${Math.round(p.rushed * 100)}% of ${inst.name}.` });
            if (p.reflectFraction > 0) hit(s, tgt, src, null, potency * p.rushed * p.reflectFraction * (1 - shooterCover(s, src, tgt.x, tgt.y)), [`${pn} reflects ${p.reflectFraction * 100}% of the ${Math.round(p.rushed * 100)}% it caught.`], { label: pn, returnFire: true, damageType: inst.damageType });   // a parry that pushes nothing back (Read the Charge) fires no return hit
            ClassRuntime?.hunterParried?.(s, tgt, src, p, classH());   // Read the Charge caught from her Quarry: Charged (merge spec H3a)
            return { potency: potency * (1 - p.rushed), why: [`A rushed ${pn} caught ${Math.round(p.rushed * 100)}%; the rest lands.`], stop: false };
          }
          log(s, { kind: "parry", actor: tgt.id, target:tgt.id, attacker: src?.id || null, ability: inst.ability || null, delivery: inst.delivery, at:[tgt.x,tgt.y], text: `${tgt.name}'s ${pn} catches ${inst.name} (reaction spent).`, why: [p.reflectFraction > 0 ? `Parry: ${inst.delivery} hits are caught in full; ${p.reflectFraction * 100}% is pushed back.` : `Parry: ${inst.delivery} hits are caught in full; nothing is pushed back.`] });
          if (p.reflectFraction > 0) { const behind = shooterCover(s, src, tgt.x, tgt.y);   // return fire meets the shooter's own cover
            hit(s, tgt, src, null, potency * p.reflectFraction * (1 - behind), [`${pn} reflects ${p.reflectFraction * 100}% of the caught potency.`, ...(behind ? [`${src?.name}'s cover takes ${Math.round(behind * 100)}% of it.`] : [])], { label: pn, returnFire: true, damageType: inst.damageType }); }
          ClassRuntime?.hunterParried?.(s, tgt, src, p, classH());   // Read the Charge caught from her Quarry: Charged (merge spec H3a)
          if (p.perfect && s.rules.reactiveDefense?.perfect?.inspiration) H.Inspiration?.gain(s, tgt, s.rules.reactiveDefense.perfect.inspiration, `${tgt.name}'s perfect parry turns ${inst.name || "the blow"} back.`);   // Mala, 2026-10-17
          return { stop: true, why: [] };
        }
      }
      return { potency, why, stop: false };
    }
    function strikeTarget(s, src, tgt, inst, potency, baseWhy) {
      if (tgt.defeated || tgt.status?.buried || !dreamCanReach(s,src,inst,tgt.x,tgt.y)) return 0;
      if (inst?.answeredBy?.includes(tgt.id)) return hit(s, src, tgt, inst, potency, baseWhy);   // answered (window.js castAnswer): straight to hit(), which cancels it; his Rebound/Membrane are not spent
      if (ClassRuntime?.magenta?.slipped?.(inst, tgt) || ClassRuntime?.magenta?.slips?.(s, src, tgt, inst, potency, classH())) return hit(s, src, tgt, inst, potency, baseWhy);   // Invisible Strings: he is gone before a parry or a Membrane is spent on it
      if (s.magentaStrings && inst && src.status?.concealed) inst = { ...inst, fromHiding: true };   // the swing breaks cover below, but nobody saw it coming
      if (ClassRuntime?.beforeStrike) { const cs = ClassRuntime.beforeStrike(s, src, tgt, inst, potency, classH()); if (cs) { potency = cs.potency; inst = cs.inst; baseWhy = baseWhy.concat(cs.why); } }   // Ranger: mark, ambush, arrow cover
      if(src.status.attention?.target===tgt.id){potency*=1.5;inst={...inst,ignoreCover:true,ignoreParry:true};baseWhy=baseWhy.concat(["Undivided Attention sharpens attacks on its one target ×1.5 and bypasses cover and parries."]);}
      if (inst && !inst.restrained && potency > 0 && (Vows ? Vows.restraintMul(s, src) : 1) !== 1) {   // Stunning Restraint: a live vow weakens custom/delayed paths; stamped instances already paid at commit (null insts fall through to hit())
        const before = potency; potency = Vows.restrainPotency(potency); inst = { ...inst, restrained: true };
        baseWhy = baseWhy.concat([`Restrained Force: harmful potency ×0.4 (${roundFn(s)(before)} → ${roundFn(s)(potency)}).`]);
      }
      const r = targetInteractions(s, src, tgt, inst, potency);
      if (r.stop) { if (r.why.length) log(s, { kind: "negate", actor: src.id, target: tgt.id, text: `${inst.name} doesn't reach ${tgt.name}.`, why: r.why, edge: r.edge }); return 0; }
      let finalPotency = r.potency; const why = baseWhy.concat(r.why);
      if (inst && ["line", "placed"].includes(inst.delivery)) {
        const dh = Math.max(-2, Math.min(2, (inst.sourceHeight ?? heightAt(s, src.x, src.y)) - heightAt(s, tgt.x, tgt.y)));
        if (dh) { const factor = 1 + dh * 0.1; finalPotency *= factor; why.push(`Elevation ${dh > 0 ? "advantage" : "disadvantage"} (${dh > 0 ? "+" : ""}${dh}): potency ×${factor.toFixed(1)}.`); }
      }
      const dealt = hit(s, src, tgt, inst, finalPotency, why);
      if (dealt > 0 && inst?.stunTempo && !tgt.defeated) {
        addStun(s, src, tgt, inst.stunTempo);
        // Cut-free (Muse-2 interactions): a staggered, exposed fighter stumbles into their own freeze — the bleed opens free.
        if (tgt.status.stagger?.expiresAt > tgt.ownerTurns && tgt.status.exposed && src?.id !== (tgt.status.exposed.by ?? tgt.status.exposed.owner) && !tgt.status.bleed) {
          tgt.status.bleed = { drain: 2, until: tgt.ownerTurns + 2, owner: src.id };
          if (src && !src.defeated) src.status.bloodyHands = { label: "Bloody Hands", owner: src.id, expiresAt: src.ownerTurns + (s.rules.rite?.bloodyHandsTurns ?? 2) };   // Rites (Muse-2): drawing blood opens the blood step
          log(s, { kind: "bleed", actor: tgt.id, text: `${tgt.name} stumbles exposed into the freeze: a cut opens free (2 LF a turn, 2 turns).`, why: ["Stagger + Exposed + Stun: the openings compound."] });
        }
      }
      return dealt;
    }
    function schedule(s, ev) { s.seq += 1; s.scheduled.push({ id: "ev" + s.seq, seq: s.seq, ...ev }); }
    // Empty attacks charge nothing (Mala, 2026-10-17): the commit site stashes inst.deferredCharge instead of
    // charging; every damage-resolution path settles it here. Zero actors struck: no charge (the tempo stays
    // spent). Clearing first keeps this idempotent if a path ever resolves twice.
    // Borrowed-but-paid techniques charge ULT (Mala, 2026-10-19): genius-learned, Contains Multitudes
    // embodied kit, orb-form kit, and pair-gated techniques authored off the pair are the fighter's real
    // actions that turn. Only the held Freestyle verse stays excluded — Freestyle charged on use and the
    // verse delivery is free (manifest marks it m.verse, which survives techniqueCommitted consuming it).
    function borrowedCharges(a, m) {
      if (!m || m.verse || !m.ability) return false;
      if ((a.learned || []).includes(m.ability)) return true;
      if ((a.form?.techniques || []).includes(m.ability)) return true;
      // Resonant Heirlooms JI1h (Mala, 2026-11-23, R-20261123-49): a wearer's own refined performance charges the ultimate bar
      // even on a non-musician, when the wearer holds that instrument at the refined tier. Basic arts keep the rule above.
      const art = INS_JI1()?.ART_INSTRUMENT?.[m.ability];
      if (art?.tier === "refined" && INS_JI1().focusForId(a, art.id)?.tier === "refined") return true;
      const M = a.embodied && !a.defeated ? a.embodied : null;
      if (M && [...(C.concepts[M.primary]?.abilities || []), ...(C.concepts[M.secondary]?.abilities || [])].includes(m.ability)) return true;
      return (ab(m.ability)?.pairs || []).some(([p, sec]) => (p === a.primary && sec === a.secondary) || (M && p === M.primary && sec === M.secondary));
    }
    // A class technique (effect "classEffect") resolves in its own handler, so what it was shows only in what it did
    // (claude-log-fixes-spec F2). It struck someone: an attack, at the attack rate. It declares potency and struck no one: an
    // empty attack. Neither, or it did its other job (markServed: the Maid's Sort and Clear): utility, at the rate read on use.
    // SETS_UP: their potency belongs to what they leave behind (a station's finished dish, a domain's penalty, a gate, a schedule), so using them is never a miss.
    const SETS_UP = new Set(["rackAndLabel", "parallelPrep", "everythingInItsPlace", "contractedDomain", "exilesGate", "grandComplication"]);
    function settleClassCharge(s, a, inst, { struck, served, spent }) {
      const dc = inst.deferredCharge; if (!dc || inst.effect !== "classEffect") return;
      if (!struck && !served && spent && !SETS_UP.has(inst.ability)) { inst.deferredCharge = null; log(s, { kind: "charge", actor: a.id, text: `${inst.name} ${spent}: no ultimate charge.`, why: ["It struck no one and left nothing new: spending what was already there builds nothing."] }); return; }
      if (!struck && (served || SETS_UP.has(inst.ability) || !(ab(inst.ability)?.potency > 0))) { inst.deferredCharge = null; chargeUltimate(s, a, ...dc); return; }
      dc[3] = 1;
      settleDeferredCharge(s, a, inst, struck);
    }
    // What a's technique does while fn runs: the blows it lands on someone else, and whether its handler says it did another job.
    // Kept here, not on the inst: the sealed-dream filter and the class handlers work on copies of it.
    let watched = null;
    const markServed = () => { if (watched) watched.served = true; };
    // A handler that reads the caster's own bar (Perfect Heist: charge past full becomes action points) settles the cast's charge first, as support.
    const chargeNow = () => { markServed(); watched?.settle?.(); };
    // It struck no one, left nothing new and helped no one, but did spend what was there (the Flare on old slick): no charge, and the log says what it did (R-20261214-20).
    const markSpent = (what) => { if (watched) watched.spent ||= what; };
    function watchUse(a, fn, settle) {
      const outer = watched, mine = { by: a.id, struck: 0, served: false, spent: null, settle }; watched = mine;
      try { fn(); } finally { watched = outer; if (outer && outer.by === mine.by) { outer.struck += mine.struck; outer.served ||= mine.served; outer.spent ||= mine.spent; } }
      return mine;
    }
    function settleDeferredCharge(s, a, inst, struck) {
      const dc = inst.deferredCharge; if (!dc) return;
      inst.deferredCharge = null;
      if (struck > 0) { chargeUltimate(s, a, ...dc.slice(0, 6), inst.riteUltMul || 1); return; }
      log(s, { kind: "charge", actor: a.id, text: `${inst.name} hits nothing: no ultimate charge.`, why: ["An attack that lands on no one builds nothing. The tempo stays spent."] });
    }
    function resolveScheduled(s, ev) {
      const src = s.actors[ev.owner]; const inst = ev.inst;
      log(s, { kind: "delayed", actor: ev.owner, text: `Turn-start trigger: ${src.name}'s ${inst.name} resolves at the start of ${s.actors[ev.trigger.actor].name}'s turn.`, edge: inst.edge });
      if (inst.delivery === "release") { hit(s, src, s.actors[inst.targets[0]], null, inst.potency, [`Impact stored by the wall is released [${inst.edge}].`], { returnFire: true, label: "Stored Impact", edge: inst.edge }); return; }
      resolveDelayed(s, ev.owner, inst);
    }
    function resolveDelayed(s, owner, inst) {
      const src = s.actors[owner];
      if (inst.decoy) return log(s, { kind: "exposure", exposure: "decoy", landed: true, actor: owner, tiles: inst.tiles, text: `${src.name}'s first mark was a decoy. Nothing lands.`, why: ["Whatever was spent answering it is spent.", "The real mark is on the person, not the tile."] });
      const why = [inst.follow ? "The real mark was on the person: it lands where they stand now." : `Committed earlier with lens ${inst.lensName}; tiles snapshotted at commit.`];
      const targets = opponentsOn(s, src, inst.tiles, true);
      if (!targets.length) log(s, { kind: "miss", actor: owner, cause: "dodged", ability: inst.ability || null, aimedAt: inst.follow || inst.target || null, text: `${inst.name} lands on empty tiles.`, why: ["Whoever it was meant for stepped out: a committed attack can be dodged by anyone with a reaction, the AP and room to move. The AI now saves these for a target that cannot (grappled, attention fixed elsewhere, stunned short of AP, or boxed in)."] });
      settleDeferredCharge(s, src, inst, targets.length);   // decoys exit above, so only the real strike settles
      for (const t of targets) strikeTarget(s, src, t, inst, inst.potency * inst.mult, why);
    }
    const opponentsOn = (s, src, tiles, includeWild = false) => {
      const set = new Set(tiles.map((t) => key(t[0], t[1])));
      const actors = Object.values(s.actors).filter((a) => !a.defeated && !a.status?.buried && (a.side !== src.side || ClassRuntime?.magenta?.betrayLegal?.(s, src, a)) && footprint(a).some(([x,y]) => set.has(key(x,y))));   // Magenta (R-20261124-15): unique biggest-threat ally is a legal line mark
      if (includeWild) actors.push(...s.wild.filter((m) => m.form === "unit" && footprint(m).some(([x, y]) => set.has(key(x, y)))).map((m) => ({ ...m, wild: true, side: "wild", maxLF: m.maxLF, status: {} })));
      return actors;
    };
    const unitsOn = (s, tiles, includeWild = false) => {
      const set = new Set(tiles.map((t) => key(t[0], t[1])));
      const actors = Object.values(s.actors).filter((a) => !a.defeated && !a.status?.buried && footprint(a).some(([x,y]) => set.has(key(x,y))));
      if (includeWild) actors.push(...s.wild.filter((m) => m.form === "unit" && footprint(m).some(([x, y]) => set.has(key(x, y)))).map((m) => ({ ...m, wild: true, side: "wild", maxLF: m.maxLF, status: {} })));
      return actors;
    };
    function terrainDamagingArea(inst) {
      const d = ab(inst.ability) || inst;
      if (structures?.isGroundTargeting) return structures.isGroundTargeting(d);
      if (d.groundTargeting != null) return !!d.groundTargeting;
      return d.effect === "damage" && (d.delivery === "placed" || !!d.area && d.area.shape !== "single");
    }
    function areaRecipients(s, src, inst, tiles, includeWild = true) {
      const pack = (() => {
        if (src && isMonster(src) && src.drawback === "mindless") return { targets: unitsOn(s, tiles, includeWild).filter(t => t.id !== src.id && t.id !== src.summoner), why: ["Mindless: it cannot tell sides."] };   // the Zombie
        if (!terrainDamagingArea(inst)) return { targets: opponentsOn(s, src, tiles, includeWild), why: [] };
        const targets = unitsOn(s, tiles, includeWild);
        const friendlyFire = targets.some(t => t.side === src.side);
        return { targets, why: friendlyFire ? ["This area damages terrain, so every unit in its footprint is vulnerable regardless of side."] : [] };
      })();
      if (src && s.film?.kind === "banquet") { const B = (typeof module === "object" && module.exports ? require("../banquet/banquet.js") : globalThis.ConceptCombatBanquet); if (B) pack.targets = pack.targets.filter((t) => !B.pairHolds(s, src, t)); }   // the Chef's table: an accepted meal keeps the pair out of each other's areas (spec 5d G2)
      if (!src || !ClassRuntime?.purposeSkips) return pack;
      const kept = [];
      for (const t of pack.targets) {
        if (ClassRuntime.purposeSkips(s, src, t)) log(s, { kind: "effect", actor: src.id, target: t.id, text: `${src.name}'s area leaves ${t.name} out: they share the purpose.` });
        else kept.push(t);
      }
      return { ...pack, targets: kept };
    }

    // Clearable fields (wild/monsters.js): any normal attack clears one, a Strike aimed at a field tile or a damaging
    // technique whose footprint covers one (Mala, 2026-10-11). Kind defaults to creeper, the only clearable field today.
    // Returns how many tiles were cleared.
    const fieldAt = (s, x, y, kind = "creeper") => (s.wild || []).some((m) => m.kind === kind && m.tiles && `${x},${y}` in m.tiles);
    function clearField(s, a, tiles, kind = "creeper", info = {}) {
      const on = (tiles || []).filter(([x, y]) => fieldAt(s, x, y, kind)); if (!on.length || !wildRules?.clearTiles) return 0;
      const r = wildRules.clearTiles(wildSnapshot(s), on, info, kind); saveWildWorld(s, r.world);
      for (const ev of r.events) log(s, { kind: ev.kind, actor: a?.id || null, tiles: ev.at ? [ev.at] : [], text: ev.text });
      return on.length;
    }
    // L2 (bryophyte): damage footprints clear every attack-clearable kind in them (the creeper by its
    // hp:null row, moss by HP), not just the named kind. Kinds with no clear.hp row (brushfire) never qualify.
    function clearFootprint(s, a, tiles, info = {}) {
      if (!wildRules?.clearTiles) return 0;   // engines wired without the wild module clear nothing
      const rows = (wildRules.data.fields || {});
      let n = 0;
      for (const kind of Object.keys(rows)) if ((rows[kind].clear || {}).hp !== undefined) n += clearField(s, a, tiles, kind, info);
      return n;
    }
    // L2 (bryophyte): the attack-clearable kind with a tile at (x, y), if any (creeper or moss). With `fire`, only a kind fire clears.
    function clearKindAt(s, x, y, fire = false) {
      const rows = (wildRules?.data?.fields || {});
      return Object.keys(rows).find((k) => ((rows[k].clear || {}).hp !== undefined) && !(fire && rows[k].clear.fire === false) && fieldAt(s, x, y, k)) || null;
    }
    function fieldLabel(kind) {
      return (((wildRules?.data?.fields || {})[kind] || {}).label) || kind;
    }
    // ── Living tiles L3 (claude-bryophyte-spec): a seeded field has an owner and a side, and acts on whoever stands on an awake
    // tile of it. Flyers pass over, however they came; Gaia is never harmed by the ground (G14).
    const seeded = (s) => (s.wild || []).filter((m) => m.form === "field" && m.owner != null && !m.done);
    const aloft = (u) => !!(u.form?.golden || H.DragonMoves?.hovering(u) || ClassRuntime?.flies?.(u));
    function fieldsUnder(s, u, on = seeded(s)) {
      if (!on.length || aloft(u)) return [];
      const under = footprint(u).map(([x, y]) => key(x, y));
      return on.filter((m) => under.some((k) => k in m.tiles && !(m.dormant && k in m.dormant)));
    }
    // The ally buff follows where units really stand, whatever moved them: entry, every action, every turn start and round end
    // (states.js placeSweep) read it from here. Staying on the mat from tile to tile keeps the same grant.
    // Mossbond (L3p): on moss they seeded themselves, the holder's grant carries `bond`, the moves it may outlast the moss by.
    // Leaving it, shoved or not, starts it (`off`); after that each action of theirs that ends on another tile spends one (`mover`,
    // from states.js afterAction; a dodge is a reply, not a move). Touching the moss again renews it. A walk is many entry calls (`only`) and one action, so entry never spends.
    const mossbond = (u) => Math.min(2, Math.max(0, Math.floor(u.perkMods?.ranks?.mossbond || 0)));
    function bondHolds(s, u, held, entering, mover) {
      const stepped = held.at[0] !== u.x || held.at[1] !== u.y;
      if (!held.bond || (!stepped && !held.off)) return false;   // no perk, or the moss died under them
      if (entering || !stepped) return true;
      if (held.off && mover === u.id && --held.bond <= 0) return false;
      if (!held.off) log(s, { kind: "state", actor: u.id, text: `Mossbond: ${u.name} stays Cushioned until the end of their ${held.bond > 1 ? "second" : "next"} move.` });
      held.off = true; held.at = [u.x, u.y]; return true;
    }
    function reconcileFields(s, only = null, mover = null) {
      const rows = wildRules?.data?.fields; if (!rows || !H.States) return;
      const on = seeded(s), ids = Object.values(rows).map((r) => r.effects?.ally?.state).filter(Boolean);
      for (const u of only ? [only] : Object.values(s.actors)) {
        if (u.defeated || u.notArrived || (!on.length && !u.states)) continue;
        const under = fieldsUnder(s, u, on).filter((m) => m.side === u.side);
        for (const id of ids) {
          const from = under.find((m) => rows[m.kind]?.effects?.ally?.state === id), held = u.states?.[id];
          if (from) {
            const inst = held || (H.States.benefitsLocked(s, u) ? null : H.States.grant(s, u, id, { by: from.owner })); if (!inst) continue;   // locked by This Statement Is False: asked again after every action, so it waits without a line each time
            const bond = under.some((m) => m.owner === u.id && rows[m.kind]?.effects?.ally?.state === id) ? mossbond(u) : 0;
            inst.at = [u.x, u.y]; delete inst.off; if (bond) inst.bond = bond; else delete inst.bond;
          } else if (held && !bondHolds(s, u, held, !!only, mover)) H.States.remove(s, u, id, held.at[0] === u.x && held.at[1] === u.y ? "the moss under them gave out" : "off the moss");
        }
      }
    }
    // A foe's bog: the creeper's own hold, never stacked and never weaker than one already there (conditions.js entangle).
    function dragFoe(s, u) {
      if (u.defeated || u.notArrived || u.boss === "gaia" || H.Kaipo?.is(u)) return;
      for (const m of fieldsUnder(s, u)) {
        const row = wildRules.data.fields[m.kind], drag = m.side !== u.side && row.effects?.foe?.entangle; if (!drag) continue;
        const before = JSON.stringify(u.status.entangled ?? null); H.entangle(u, drag.lostMove);
        if (JSON.stringify(u.status.entangled) !== before) log(s, { kind: "terrain", actor: m.owner, target: u.id, tiles: [[u.x, u.y]], text: row.log.foeEntry.replace("<name>", u.name), why: [row.text] });
      }
    }
    function fieldRoundEnd(s) {
      reconcileFields(s); for (const u of Object.values(s.actors)) dragFoe(s, u);
      const p = s.actors.player;   // L3p: the matStands deed, a round the player ends standing on a field of their own (account.js deedsFrom)
      if (p && !p.defeated && !p.notArrived && fieldsUnder(s, p).some((m) => m.owner === p.id)) (s.matStandsLog ||= []).push({ actor: p.id, round: s.round });
    }
    // The one way a fighter starts a field (Communion L5, scenarios L7). Returns { ok, tiles } or { ok: false, error }; `dry` only asks.
    function seedField(s, a, kind, tiles, dry = false) {
      if (!wildRules?.seedField) return { ok: false, error: "The wild rules are not on in this battle." };
      const r = wildRules.seedField(wildSnapshot(s), kind, tiles, a.id); if (r.error) return { ok: false, error: r.error };
      if (dry) return { ok: true, tiles: r.tiles };
      saveWildWorld(s, r.world);
      for (const ev of r.events) log(s, { kind: "terrain", actor: a.id, tiles: ev.tiles, text: ev.text });
      reconcileFields(s);
      return { ok: true, tiles: r.tiles };
    }
    return { lines: { attackLine }, settleStances, shooterCover, reconcileFields, fieldRoundEnd, seedField, fieldAt, clearField, clearFootprint, clearKindAt, fieldLabel, roundFn, findOpp, hit, soulFrac, soulBand, soulMaxFor, woundSoul, mendSoul, concentrationProfile, concentrationCheck, applyFall, applyEntryEffects, lineStop, negateAtBarrier, targetInteractions, strikeTarget, schedule, pactLeave,
      resolveScheduled, resolveDelayed, opponentsOn, unitsOn, terrainDamagingArea, areaRecipients, settleDeferredCharge, settleClassCharge, watchUse, markServed, chargeNow, markSpent, borrowedCharges };
  })();
});
