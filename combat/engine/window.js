"use strict";
// Announced ultimates: the defensive window and responses.
// A part of the Concept Combat engine, split out of engine.js on 2026-10-11 (tools/split-engine.mjs). It is not a
// module in its own right: engine.js installs it with the host object H (everything the engine closure has in
// scope) and it hands back the functions it defines. Function bodies are exactly as they were in engine.js.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).window = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { addStun, ClassRuntime, continueTurnStart, currentId, dist, dodgeCostFor, endTurn, grappled, hit, key, log, opponentsOn, paths, resolveAbility, resolveDelayed } = H;
    const INS = () => (typeof module === "object" && module.exports ? (() => { try { return require("../workshop/instruments.js"); } catch { return null; } })() : globalThis.ConceptCombatWorkshopInstruments) || null;   // Resonant Heirlooms JI1
    const INS_ART = { has: (id) => !!(id && INS()?.ART_INSTRUMENT?.[id]) };   // JI1c: read from instruments.js ART_INSTRUMENT, the one list (a hand list here missed new arts)
    const apWords = (n, owed) => (n ? `${n} AP${owed}` : "no action points");   // a free dodge (a blurred speedster's, R-20261115-30) says so, not "0 AP, owed next turn"
    const starReactionTax = (s, d, attackerId) => (ClassRuntime?.actor && attackerId ? ClassRuntime.actor.reactionTax(s, d, attackerId) : 1);   // GDP taxes reactions off the star's attacks
    const hasReflexes = (u) => (u?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === "insaneReflexes");
    const hasAgility = (u, s) => (u?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === "godlyAgility") && !(s && H.Tally?.binds(s, u));   // the ledger boss forgives no debt

    // ── reactive defense (Mala, 2026-10-15; docs/reactive-defense.md) ──────
    // A ranged attack you can see coming selects you, announced or not: you may answer it with one technique marked
    // `reactive` (Shield Wall on a tile of the incoming line, Rebound, Membrane). It spends the round's one reaction (the
    // same token as Guard and the dodge: "if you spend it the rest you have to endure"), its ΦF now, and its action
    // points now on your own turn or as next-turn tempo debt otherwise.
    const RD = (s) => s.rules.reactiveDefense;
    // True Super Speed SS2 (Nothing Is Sudden; R-20261114-21 ruling 4): a blurred speedster sees a shot at them coming at any range, adjacent
    // included, and gets the whole answer window (Guard, dodge, a reactive technique), not only the reactive one. A shot, not a field or an area.
    const pointShot = (inst) => inst.delivery !== "field" && (!inst.area || ["single", "line"].includes(inst.area.shape));   // single targets and lines only; every other shape is an area
    const nothingSudden = (s, d, inst) => {
      const a = s.actors[inst.owner];
      return !!a && !!d && H.blur(s, d) && pointShot(inst) && opponentsOn(s, a, s.pending?.announcedTiles || inst.tiles, false).some((u) => u.id === d.id);
    };
    function seesItComing(s, d, inst) {
      const a = s.actors[inst.owner];
      if (SA(s) && H.Stealth?.concealed(a)) return false;   // R-20261222-78 (6): nobody sees a Concealed attacker's blow coming
      return !!a && H.hasSight(s, d.x, d.y, a.x, a.y) && dist(s, a.x, a.y, d.x, d.y) >= (H.blur(s, d) && pointShot(inst) ? 0 : (RD(s)?.minRange ?? 2));
    }
    // ── seen attacks (SA1; content.js rules.seenAttacks) ──
    const SA = (s) => (s.rules.seenAttacks?.on ? s.rules.seenAttacks : null);
    // Close answers (SA2; R-20261222-50 (2)): the techniques on rules.seenAttacks.answersClose also answer from inside minRange, at the same rushed share. Every other
    // technique stays shut there, so a new one has to be put on the list. seesItComing keeps its range: the ranged-only techniques and the speedster's rule lean on it.
    const answersClose = (s, id) => !!SA(s)?.answersClose?.includes(id);
    const seesUpClose = (s, d, inst) => { const a = s.actors[inst.owner]; return !!SA(s) && !!a && !H.Stealth?.concealed(a) && H.hasSight(s, d.x, d.y, a.x, a.y); };
    const isTarget = (s, d, inst) => { const a = s.actors[inst.owner]; return !!a && opponentsOn(s, a, inst.tiles, false).some((u) => u.id === d.id); };
    // Is there anything to brace for? Played out twice on a copy, live and not as a preview, with the reaction already spent in the braced one: a wall or a ward
    // may stop the blow, and an armed Rebound, a Shadow Step or a woven suit answers by itself with the very reaction a brace would spend. Asked of a real attack that is landing, never of one the computer only imagines: those are
    // unfinished, and it weighs the brace against taking the blow anyway.
    function braceSaves(s, d, inst) {
      if (s.preview) return true;
      const left = (braced) => { const t = liveCopy(s), blow = H.clone(inst); Object.assign(t, { pending: null, phase: "action" });
        if (braced) { blow.quickGuard = { ...blow.quickGuard, [d.id]: SA(s).guard }; t.actors[d.id].reaction -= 1; }
        H.resolveAbility(t, t.actors[inst.owner], blow); return Math.max(0, t.actors[d.id]?.lf ?? 0); };
      const whole = left(false); return whole <= 0 || left(true) > whole;   // a blow that would fell them always asks (R-20261222-52), even when a brace isn't enough
    }
    // The quick Guard: one unannounced attack, seen from any distance, covered with all its parts. A hit is halved once, so under a stance or a
    // Guard at least as strong it saves nothing (braceSaves). openReactionWindow has already refused announced, quickened and direct hits.
    function quickGuard(s, d, inst, truth = false) {
      const R = SA(s), a = s.actors[inst.owner];
      if (!R || !a || inst.bypassGuard || inst.convene || inst.grab || inst.limb) return null;
      if (!(d.reaction > 0) || H.HeldFire.handsFull(d) || !isTarget(s, d, inst)) return null;
      if (H.Stealth?.concealed(a) || !H.hasSight(s, d.x, d.y, a.x, a.y)) return null;
      if (shownDelivery(s, d, inst, truth) !== inst.delivery) return null;   // a believed lie: they brace for nothing, once (openReactionWindow says so and they learn)
      return { kind: "guard", quick: true, multiplier: R.guard };
    }
    // The standing order: a small unannounced hit that does nothing but damage just lands. One that could fell somebody always asks, and so does one that
    // does anything else, whether it comes from the technique or from who sent it (R-20261224-09, R-20261224-55). The attack is played out on a copy, live and
    // not as a preview, because a preview leaves out what follows a real hit (a poisoned blade, the Wizard's curse, a slow). Then everything that changed must
    // be on a short list of what damage and book-keeping touch, or be what a stranger's blow of the same size would do to that body too (what every hit does is what a hit is). Anything else asks.
    const PLAIN = new Set(["lf", "pain", "ego", "lastHit", "lastBasicHit", "lastDamageType", "inspiredBy", "waterDepth", "waterSafeAt", "waterContact", "birdMountain"]);   // what any hit leaves on a body, and the note of the water underfoot
    const RECORDS = new Set(["actors", "preview", "answerPreview", "seq", "log", "revealFeed", "stats", "knowledge", "observedAbilities", "observedAt", "auditMemory", "turnDamageCounts", "mirror", "rivalAimRound", "spirit", "cls", "lastClashRound", "performers",
      "corollaSeen", "corpseMade", "fearN", "fleeLog", "insight", "maidMaintenance", "floes", "land", "lookHit", "wildRecent", "dreamRecent", "deeds", "injuryN", "copRolledRound", "kaibaSwats", "magentaStrings"]);   // what was seen, said and counted (actors are read one by one)
    const WEAR = new Set(["terrainDamage", "terrainSkin"]);   // of the arena, the ground's own wear
    const STANDS = new Set(["terrainEffects", "prophecies", "barriers", "traps", "scheduled", "wildTelegraphs", "trueFormFields", "propertyClaims", "magentaThreads", "wild", "objects"]);   // things that stand on the board, scenery and animals too: one worn, hurt or broken by the blow is damage, a new one is not
    const differs = (a, b) => a !== b && JSON.stringify(a) !== JSON.stringify(b);
    const keysOf = (a, b) => new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    const added = (was, now) => { const had = new Set(Object.values(was || {}).map((e) => e?.id ?? JSON.stringify(e))); return Object.values(now || {}).some((e) => !had.has(e?.id ?? JSON.stringify(e))); };
    const moved = (k, was, now) => (STANDS.has(k) ? added(was, now) : differs(was, now));
    // Everything a blow did besides plain damage, as a set of names: the body's own fields, its statuses and states one by one, and the battle's.
    function beyondDamage(s, t, side) {
      const out = new Set();
      for (const k of keysOf(s, t)) if (k === "arena") { for (const f of keysOf(s.arena, t.arena)) if (!WEAR.has(f) && moved(f, s.arena?.[f], t.arena?.[f])) out.add(`arena.${f}`); }
        else if (!RECORDS.has(k) && moved(k, s[k], t[k])) out.add(k);
      for (const id of keysOf(s.actors, t.actors)) { const u = s.actors[id], v = t.actors[id];
        if (!u || !v) { out.add(`${id} comes or goes`); continue; }
        if (u.side === side) continue;   // what it does for its own side is not done to you
        for (const k of keysOf(u, v)) if (k === "status" || k === "states") { for (const q of keysOf(u[k], v[k])) if (differs(u[k]?.[q] || null, v[k]?.[q] || null)) out.add(`${id}.${k}.${q}${v[k]?.[q] ? "" : " gone"}`); }   // a ward worn down is not a ward taken away
          else if (!PLAIN.has(k) && differs(u[k], v[k])) out.add(`${id}.${k}`); }
      return out;
    }
    const falls = (s, t) => Object.values(t.actors).some((v) => s.actors[v.id] && !s.actors[v.id].defeated && s.actors[v.id].lf > 0 && (v.defeated || v.lf <= 0));
    const lasting = (s, t) => Object.values(t.actors).some((v) => (v.routed && !s.actors[v.id]?.routed) || (v.injuries && differs(s.actors[v.id]?.injuries, v.injuries)));   // running away and a wound: any blow this heavy may cause them, so a stranger's would too, and they are asked about by name
    const liveCopy = (s) => { const { log: history, ...rest } = s, t = H.clone(rest); t.log = history.slice(); delete t.preview; delete t.answerPreview; return t; };   // the log is only added to, so its entries are shared (as in apply)
    // The Tourist always keeps a way out (R-20261228-13). Lands the technique on a copy: true when that would close his only way.
    // Asked where a technique is announced (actions-technique.js) and again below as it lands, so apply's own check never refuses an answer.
    function sealsExit(s, a, inst) {
      const T = H.Tourist, h = T && H.touristH(); if (!T || !Object.values(s.actors).some((u) => T.is(u) && T.active(u)) || !T.exitsUsable(s, h)) return false;
      const after = liveCopy(s); Object.assign(after, { pending: null, phase: "action" });
      H.resolveAbility(after, after.actors[a.id], H.clone(inst));
      return T.topologyChanged(s, after) && !T.exitsUsable(after, h);
    }
    const stranger = (a) => ({ id: a.id, name: a.name, side: a.side, x: a.x, y: a.y, lf: a.lf, maxLF: a.maxLF, pf: 0, maxPF: a.maxPF, tempo: a.tempo, level: a.level, proficiency: a.proficiency, ownerTurns: a.ownerTurns, ego: a.ego, character: null, primary: null, secondary: null, traits: [], abilities: [], inventory: [], passives: {}, status: {}, lens: {} });
    function justLands(s, a, inst, targets) {
      const R = SA(s), size = Math.round((inst.potency || 0) * (inst.mult ?? 1)); if (!R || size > R.landsAt) return false;
      if (targets.some((t) => size >= t.lf) || H.ab(inst.ability)?.states?.grant?.some((g) => g.to === "target")) return false;   // a state put on the target comes after the hit (states.js), so the copy can't show it
      const whole = liveCopy(s); H.resolveAbility(whole, whole.actors[a.id], H.clone(inst));
      if (falls(s, whole) || lasting(s, whole)) return false;
      const more = beyondDamage(s, whole, a.side); if (!more.size) return true;
      const bare = liveCopy(s), by = (bare.actors[a.id] = stranger(bare.actors[a.id]));
      for (const u of targets) H.hit(bare, by, bare.actors[u.id], { name: inst.name, delivery: inst.delivery, damageType: inst.damageType, tier: inst.tier, owner: a.id, potency: inst.potency }, size, [], {});
      const plain = beyondDamage(s, bare, a.side); return [...more].every((k) => plain.has(k));
    }
    // What the defender can know about the attack (Mala, 2026-10-15): a revealed technique says out loud what it does, so
    // the defender is told which answers it beats; an unrevealed one is judged by what each answer normally stops, and a
    // defender whose answer already failed against it this battle has learned. Revealing pays ×1.15 for that information.
    const knowsAttack = (s, d, inst) => !!s.disclosures?.[inst.owner]?.[inst.ability];
    // Deception (Mala's loop 1a1423989bf, 2026-10-17): the defender answers what it believes. A deceiver's (Deception as
    // primary or secondary) unrevealed attack shows the other kind of delivery: a line looks like a field, anything else
    // looks like a line. So a wall or Membrane goes up against a field that walks through it, and a real line shot finds
    // the defender thinking walls are useless. Revealed, already seen through (fooled once by this attacker this battle),
    // or immune to Deception (an AGI that has seen the trick): the defender sees the true delivery.
    const seesThrough = (s, d, atk) => !!s.seenThrough?.[d.id]?.[atk.id] || (d.takeoff?.immune || []).includes("deception");
    const shownDelivery = (s, d, inst, truth = false) => {
      const atk = s.actors[inst.owner];
      if (truth || RD(s)?.deceives === false || !atk || !H.hasDeception(atk) || knowsAttack(s, d, inst) || seesThrough(s, d, atk)) return inst.delivery;
      return inst.delivery === "line" ? "field" : "line";
    };
    const learnedFails = (s, d, inst, ability) => s.log.some((e) => e.kind === "answered" && e.target === d.id && e.attackAbility === inst.ability && e.attacker === inst.owner && e.ability === ability && !e.worked);
    const canPayAp = (s, d, ap) => d.id === currentId(s) ? d.tempo >= ap : hasAgility(d, s) || (d.tempoDebt || 0) + ap <= s.rules.maxTempoDebt;
    const lfRefuse = (d, m) => m.lfPrice && d.lf <= m.lfPrice ? `${m.name} costs ${m.lfPrice} LF: you need more than that left (have ${d.lf}).` : null;
    const lfPay = (s, d, m) => { if (!m.lfPrice) return; d.lf -= m.lfPrice; log(s, { kind: "act", actor: d.id, text: `${d.name} pays ${m.lfPrice} LF for ${m.name} (${d.lf}/${d.maxLF}).`, why: ["A technique's LF price is paid once it is legal (a reaction or a borrowed echo too), and it can never leave the caster below 1 LF."] }); };
    const answerAp = (s, m, d, attack) => Math.ceil((ClassRuntime?.auditor.reactionAp(s,d,attack||{},Math.ceil(m.tempoCost * (RD(s)?.answerApShare ?? 1))) ?? Math.ceil(m.tempoCost * (RD(s)?.answerApShare ?? 1))) * (H.slimedCostMul ? H.slimedCostMul(s, d) : 1));   // the reaction is fast: a reactive answer pays only its share of the tempo cost; slime prices it (loop#1a250f6c82c, Mousing AD pass 5: holds do not price reactions, so only the slime half applies)
    // An answer ultimate (My Answer Has Changed, docs/beam-clash.md §2): a hard reaction to any attack he sees coming, from an
    // attacker within its reach and in sight, once the bar is full (ΦF or 1 Inspiration pays: docs/inspired-ultimates.md).
    function answerReady(s, d, x, atk, def, inst) {
      return !!atk && (inst?.potency || 0) > 0 && (inst.effect === "damage" || inst.effect == null) && !atk.defeated && x.affordable && canPayAp(s, d, answerAp(s, x.m, d, inst)) && dist(s, d.x, d.y, atk.x, atk.y) <= (def.answer.range ?? 5) && H.hasSight(s, d.x, d.y, atk.x, atk.y);
    }
    // The answer meets the attack and both cancel out (Mala: "in the case of this technique, it would cancel out"): the attack
    // does nothing to him; nobody takes the difference. Strength is his 22 plus stored energy, set against what was coming.
    function castAnswer(s, d, opt, attack) {
      const m = H.manifest(s, d, opt.ability), now = d.id === currentId(s), atk = s.actors[attack.owner];
      const tax = starReactionTax(s, d, attack?.owner), apCost = answerAp(s, m, d, attack) * tax, inspired = H.inspiredPay(s, d, m);
      const noLf = lfRefuse(d, m); if (noLf) return noLf;
      if (inspired) H.Inspiration.spend(s, d, s.rules.inspiration?.ultimatePoint ?? 1, "perform"); else d.pf -= m.cost;
      lfPay(s, d, m);
      H.signsSpent(s, d, m);   // Hand Signs HS1: the one answer that can draw a rite (riteDraws)
      if (now) { d.tempo -= apCost; d.tempoSpent = (d.tempoSpent || 0) + apCost; } else if (!hasAgility(d, s)) d.tempoDebt = (d.tempoDebt || 0) + apCost;
      d.reaction -= 1;
      d.ultimateCharge = Math.max(0, (d.ultimateCharge || 0) - s.rules.ultimateChargeMax); H.Inspiration?.ultimateFired(s, d); if (d.status.ward?.flow) d.status.ward = null; d.flowOn = false;
      const stored = Math.min(30, s.cls?.stored?.[d.id] || 0); if (s.cls?.stored) s.cls.stored[d.id] = 0;
      const strength = (m.potency || 0) + stored, incoming = Math.round((attack.potency || 0) * (attack.mult || 1));
      (attack.answeredBy ||= []).push(d.id); if (Array.isArray(attack.targets)) attack.targets = attack.targets.filter((id) => id !== d.id);   // nothing of it reaches him: no hit, no rider
      s.stats.abilityUses[opt.ability] = (s.stats.abilityUses[opt.ability] || 0) + 1;
      H.Exposure?.used?.(s, d, opt.ability, m);
      log(s, { kind: "respond", actor: d.id, target: atk?.id, response: "technique", ability: opt.ability, answer: true, strength, incoming, apCost,
        text: `${d.name} answers ${attack.name} with ${m.name}: “${m.announce || "That doesn't work on me anymore."}” The two meet and cancel out.`,
        why: [`Answer strength ${strength} (${m.potency} + ${stored} stored) against ${attack.name}'s ${incoming} potency coming in: they cancel, and neither side takes the difference.`,
          `Paid: the full ultimate bar, ${inspired ? "1 Inspiration for the ΦF" : `${m.cost} ΦF`}, the round's reaction and ${apCost} AP${now ? "" : " as next-turn tempo debt"}.`] });
      (s.pending.answers ||= []).push({ defender: d.id, ability: opt.ability });
    }
    // Throw a Line measures range to the ally under attack. The Bear herself can stand near the shooter.
    // Rescuers stand off the marked tiles. Add them at impact, even if the target
    // cannot answer. A delayed technique's first warning only sets the schedule.
    function lineRescuers(s, inst, defenders) {
      if (inst.effect !== "damage" || inst.area?.shape !== "single") return [];
      return Object.values(s.actors).filter(u => u.character === "bear_anchor" && !defenders.includes(u) &&
        reactiveOptions(s, u, inst).some(o => o.ability === "throw_a_line")).map(u => u.id);
    }
    function finishRescue(s, p, a, mark) {
      if (p.inst.thrownLine && !s.outcome) {
        const { owner, target } = p.inst.thrownLine, rescuer = s.actors[owner], mate = s.actors[target];
        if (rescuer && mate && !rescuer.defeated && !mate.defeated &&
            s.log.slice(mark).some(e => e.kind === "damage" && e.target === mate.id && e.actor === a.id)) {
          // The catch stops the attack, never the voluntary ride back. Leave an unused catch intact.
          const catchLine = mate.status.anchor?.lineBy === owner ? mate.status.anchor : null;
          if (catchLine) delete mate.status.anchor;
          H.drawOneTile(s, rescuer, mate, rescuer.x, rescuer.y);
          if (catchLine && !mate.defeated && !mate.status.anchor) mate.status.anchor = catchLine;
        }
      }
    }
    function lineAnswer(s, d, inst) {
      if (d.character !== "bear_anchor" || inst.thrownLine || d.notArrived || d.status?.buried ||
          inst.ability === "strike" || inst.delivery === "contact" || inst.effect !== "damage" ||
          !(inst.potency > 0) || inst.area?.shape !== "single") return null;
      const atk = s.actors[inst.owner];
      if (!atk || atk.side === d.side) return null;
      const mate = opponentsOn(s, atk, inst.tiles, false).find(u => u !== d && !u.notArrived && u.side === d.side);
      if (!mate || mate.status?.buried || !H.dreamSame(s, d.x, d.y, mate.x, mate.y) ||
          dist(s, atk.x, atk.y, ...H.nearTile(mate, atk.x, atk.y)) < (RD(s)?.minRange ?? 2)
          || dist(s, d.x, d.y, ...H.nearTile(mate, d.x, d.y)) > 3) return null;
      return { kind: "technique", ability: "throw_a_line", name: "Throw a Line", coverFor: mate.id, target: [mate.x, mate.y], apCost: 0, pf: 0 };
    }
    function reactiveOptions(s, d, inst, truth = false) {
      const R = RD(s); if (!R?.enabled || !d || d.defeated || inst.directHit || s.film?.kind === "banquet" || s.film?.kind === "cardDuel" || inst.quickened || inst.audienceOnly || !(d.reaction > 0)) return [];   // the Chef's table and Card Game: no reaction inside
      const rescue = SA(s) && H.Stealth?.concealed(s.actors[inst.owner]) ? null : lineAnswer(s, d, inst);   // nobody sees a Concealed attacker's blow coming, a rescuer included
      if (rescue) return [rescue];
      const upClose = !inst.announced && !seesItComing(s, d, inst);   // too near for the ranged rule: only the close list answers, and only what they can see
      if (upClose && !seesUpClose(s, d, inst)) return [];
      const atk = s.actors[inst.owner], out = [], shown = shownDelivery(s, d, inst, truth);   // the delivery the defender believes (truth: what it would see unfooled)
      const targeted = opponentsOn(s, atk, inst.tiles, false).some((u) => u.id === d.id);
      const coverOnly = !targeted && !inst.announced;   // W1c: in a reactive window a non-target answers only by covering (announced keeps wall answers for off-tile defenders)
      for (const x of H.availableAbilities(s, d.id, { answers: true })) {
        const m = x.m, def = H.ab(x.id);
        if (upClose && !answersClose(s, x.id)) continue;
        if (coverOnly && x.id !== "fixedGaze" && x.id !== "purpleLitany" && x.id !== "guestPortion" && x.id !== "objection" && x.id !== "foldAway") continue;
        if (def?.answer) { if (answerReady(s, d, x, atk, def, inst)) out.push({ kind: "technique", ability: x.id, target: [atk.x, atk.y], apCost: answerAp(s, m, d, inst), pf: H.inspiredPay(s, d, m) ? 0 : m.cost, name: m.name, answer: true, ...(H.inspiredPay(s, d, m) ? { inspired: true } : {}) }); continue; }
        if (!def?.reactive || d.pf < m.cost || !canPayAp(s, d, answerAp(s, m, d, inst)) || (m.lfPrice && d.lf <= m.lfPrice)) continue;
        if ((m.oncePerTurn && (d.onceTurns || {})[x.id] === d.ownerTurns) || (m.oncePerBattle && (d.onceBattle || {})[x.id])) continue;   // a spent once-a-turn or once-a-battle art (a worn soul's lent Rebound, R-20261124-06) is not offered
        // JI1: an instrument answer is offered only with its source rights. Untuned but Inspired
        // gets its own row carrying the substitute flag; nothing else changes shape.
        let insSub = false;
        if (INS_ART.has(x.id)) {
          if (!INS()?.check(s, d, x.id, {})) insSub = false;
          else if (!INS()?.check(s, d, x.id, { instrumentInspiration: true })) insSub = true;
          else continue;
        }
        if (learnedFails(s, d, inst, x.id)) continue;   // it failed against this technique already this battle
        const opt = (at) => ({ kind: "technique", ability: x.id, target: at, apCost: answerAp(s, m, d, inst), pf: m.cost, name: m.name });
        if (x.id === "objection") { const offer=ClassRuntime.auditor.option(s,d,inst,shown,H); if(offer)out.push({...opt(offer.target),...offer}); continue; }
        if (x.id === "plateChoir") { const offer = ClassRuntime?.law?.choirOption(s, d, inst, H); if (offer) out.push({ ...opt(offer.target), ...offer }); continue; }   // Chitinous Archbishop (F3): law/law.js
        if (x.id === "foldAway") {   // Clown SA4a: Fold Away answers a ranged 2+ hit on an ally within 4
          if (!atk || inst.ability === "strike" || inst.delivery === "contact" || dist(s, atk.x, atk.y, d.x, d.y) < (RD(s)?.minRange ?? 2)) continue;
          for (const u of opponentsOn(s, atk, inst.tiles, false)) {
            if (u.side !== d.side || u.defeated || u.id === d.id || u.status?.foldedAway) continue;
            if (dist(s, d.x, d.y, u.x, u.y) > 4) continue;
            out.push({ ...opt([u.x, u.y]), foldFor: u.id });
          }
          continue;
        }
        if (x.id === "guestPortion") {   // SH2: every attacked ally within 4 of her seated guest, nearest guest takes it
          for (const u of opponentsOn(s, atk, inst.tiles, false)) {
            if (u.side !== d.side || u.defeated || dist(s, atk.x, atk.y, u.x, u.y) < (RD(s)?.minRange ?? 2)) continue;
            const uic = u.status?.intercept;
            if (uic && uic.uses > 0 && (uic.until == null || uic.until >= u.ownerTurns)) continue;   // never over standing cover (oathGuard coverWard precedent)
            const near = Object.values(s.actors).filter((g) => !g.defeated && g.id !== u.id && g.companion?.guest && g.companion.owner === d.id && dist(s, g.x, g.y, u.x, u.y) <= 4)
              .sort((p, q) => dist(s, p.x, p.y, u.x, u.y) - dist(s, q.x, q.y, u.x, u.y))[0];
            if (near) out.push({ ...opt([u.x, u.y]), portionFor: u.id, portionGuest: near.id });
          }
          continue;
        }
        if (m.effect === "barrier") {
          if (x.id === "fixedGaze" && (!d.status?.ward?.image || !seesItComing(s, d, inst))) continue;   // Fixed Gaze rides on Hold the Image and meets shots it sees coming: announced or not, closer than minRange means no gaze (triage 2026-11-04: the ranged gate)
          if (x.id === "fixedGaze" && coverOnly) { for (const t of opponentsOn(s, atk, inst.tiles, false)) if (t.side === d.side && t.id !== d.id && !t.defeated && !t.status?.ward && dist(s, d.x, d.y, t.x, t.y) <= 2) out.push({ ...opt([t.x, t.y]), coverFor: t.id }); continue; }   // W1c cover: the image meets a shot at an unwarded ally within 2 (a warded ally needs nothing; the image never overwrites)
          if (x.id === "purpleLitany" && !seesItComing(s, d, inst)) continue;   // Purple Litany (Bishop F4): a twin of Fixed Gaze with no prepaid image; the ranged gate is the same
          if (x.id === "wardField" && (!seesItComing(s, d, inst) || inst.ability === "strike" || inst.delivery === "contact" || dist(s, atk.x, atk.y, d.x, d.y) < 2)) continue;   // Ward Field (Shardback F5a): ranged 2+ only, never a Strike or contact hit
          if ((x.id === "smize" || x.id === "laurelGuard") && (!targeted || !seesItComing(s, d, inst) || inst.ability === "strike" || inst.delivery === "contact" || !atk || dist(s, atk.x, atk.y, d.x, d.y) < (RD(s)?.minRange ?? 2))) continue;   // Burlesque Dancer SA4c: Smize answers a ranged 2+ shot at her
          if (inst.breakWard && d.id === inst.breakWardFoe) continue;   // Cipher break (Eldritch F6): her next Cipher refined ignores one ward on the marked foe
          if (x.id === "ossifiedWard" && (!seesItComing(s, d, inst) || inst.ability === "strike" || inst.delivery === "contact" || dist(s, atk.x, atk.y, d.x, d.y) < 2 || d.ossifiedRound === s.round)) continue;   // Ossified Ward (Eldritch F6): ranged 2+ only, never a Strike or contact hit, once a round
          if (x.id === "purpleLitany" && coverOnly) { for (const t of opponentsOn(s, atk, inst.tiles, false)) if (t.side === d.side && t.id !== d.id && !t.defeated && !t.status?.ward && dist(s, d.x, d.y, t.x, t.y) <= 2) out.push({ ...opt([t.x, t.y]), coverFor: t.id }); continue; }
          if (x.id === "sunWard" && !(H.States?.sunWardOpen?.(s, d) && (answersClose(s, x.id) ? seesUpClose(s, d, inst) : seesItComing(s, d, inst) && dist(s, d.x, d.y, atk.x, atk.y) >= 2))) continue;   // Sun Ward (Treasure Hunter TH1b): base form only, no ward already held, and an attack he sees coming, announced or not (states.js); from minRange or more unless the close list is on (SA2)
          if (m.range === 0) { out.push(insSub ? { ...opt([d.x, d.y]), instrumentInspiration: true } : opt([d.x, d.y])); continue; }   // Fortress lens: a ward on yourself
          if (shown !== "line" || !atk) continue;   // a wall stops only line deliveries (as far as the defender can tell)
          const between = new Set(H.line(atk.x, atk.y, d.x, d.y).slice(1, -1).map(([x, y]) => key(x, y)));
          for (const l of H.targeting(s, d.id, x.id).legal) if (between.has(key(l.at[0], l.at[1]))) out.push(opt(l.at));
        } else if (m.effect === "parry") {   // only where the graph lets it catch: an attack that disrupts or bypasses Rebound is not offered
          const c = inst.concept, beaten = c && (H.findOpp(c, "barrier", "disrupts", inst.delivery) || H.findOpp(c, "barrier", "bypasses", inst.delivery, "ignoreParry"));
          if ((def.parry?.catches || []).includes(shown) && !(knowsAttack(s, d, inst) && (beaten || inst.ignoreParry))) out.push(opt([d.x, d.y]));
        } else if (m.effect === "membrane") { if (shown === "line" && !(knowsAttack(s, d, inst) && !(inst.concept && H.findOpp("selectivity", inst.concept, "negates", "line")))) out.push(opt([d.x, d.y])); }
        else if (m.effect === "archivistWard" && def?.reactive) {   // Šammu SN1a2: Protective Sleeve answers an eligible attack on the carrier itself, warding the carrier (cast on the own turn it still wards any legal ally)
          if (targeted && atk && !coverOnly && (answersClose(s, x.id) || dist(s, atk.x, atk.y, d.x, d.y) >= (RD(s)?.minRange ?? 2))) out.push(opt([d.x, d.y]));
        }
      }
      return out;
    }
    // Opened by the ability handler (actions.js) for an unannounced attack. False when nobody can answer it. Previews skip
    // it, except the AI's answer model (s.answerPreview, engine/ai.js), which plays out the answer it expects.
    // Said once a battle, the first time the order lets a hit through to the player's side.
    function tellOrder(s, targets) {
      const t = targets.find((u) => u.side === "player" && u.reaction > 0); if (s.preview || s.toldSmallHits || !t) return;
      s.toldSmallHits = true;
      log(s, { kind: "act", actor: t.id, text: `${t.name} lets a small hit come and keeps the reaction.`, why: [`Unannounced hits of ${SA(s).landsAt} potency or less that do nothing but damage land without stopping the game, unless one could fell you.`] });
    }
    function openReactionWindow(s, a, inst, d) {
      const R = RD(s); if (!R?.enabled || (s.preview && !s.answerPreview) || inst.announced || inst.deception || inst.audienceOnly || inst.quickened || inst.directHit || s.film?.kind === "banquet" || s.film?.kind === "cardDuel") return false;   // the Chef's table and Card Game: no window opens inside
      const eff = d.effect === "prototype" ? inst.effect : d.effect, tgt = ["prototype", "recombine"].includes(d.effect) ? inst.target : d.target;   // Innovation: judge a copy by what it became (its manifest), not the slot
      if (d.timing === "delayed" || !(inst.potency > 0) || (eff !== "damage" && d.effect !== "recombine") || !["enemy", "tile"].includes(tgt)) return false;   // an attack aimed at a unit, or at tiles you stand on
      const targets = opponentsOn(s, a, inst.tiles, false);
      if (targets.length === 1 && ClassRuntime?.magenta?.slips?.(s, a, targets[0], inst, inst.potency, H)) return false;   // Invisible Strings: a blow he is about to slip asks nobody anything
      if (justLands(s, a, inst, targets)) { tellOrder(s, targets); return false; }
      const cover = [];   // W1c: Fixed Gaze covers an ally of a target (reactiveOptions offers it; only it)
      for (const t of targets) for (const g of Object.values(s.actors)) if (g.side === t.side && g.id !== t.id && !g.defeated && !g.notArrived && !targets.some((u) => u.id === g.id) && !cover.some((u) => u.id === g.id) &&
          (dist(s, g.x, g.y, t.x, t.y) <= 2 || lineAnswer(s, g, inst))) cover.push(g);
      for (const t of targets) for (const o of Object.values(s.actors)) {   // Clown SA4a: a Clown within 4 of an attacked ally may Fold them away from a ranged 2+ shot
        if (o.side !== t.side || o.id === t.id || o.defeated || o.notArrived || targets.some((u) => u.id === o.id) || cover.some((u) => u.id === o.id)) continue;
        if ((o.character === "clown" || (o.primary === "folding" && o.secondary === "collage")) && dist(s, o.x, o.y, t.x, t.y) <= 4) cover.push(o);
      }
      for (const t of targets) for (const o of Object.values(s.actors)) {   // Guest's Portion (SH2): a shaman whose seated guest stands near an attacked ally may answer for them
        if (o.side !== t.side || o.id === t.id || o.defeated || o.notArrived || targets.some((u) => u.id === o.id) || cover.some((u) => u.id === o.id)) continue;
        if (Object.values(s.actors).some((g) => !g.defeated && g.companion?.guest && g.companion.owner === o.id && dist(s, g.x, g.y, t.x, t.y) <= 4)) cover.push(o);
      }
      for(const d of Object.values(s.actors))if(!targets.includes(d)&&!cover.includes(d)&&reactiveOptions(s,d,inst).some(o=>o.ability==="objection"))cover.push(d);   // Auditor Goblin W2: an Objection holder anywhere may answer
      const defenders = [...targets, ...cover].filter((t) => reactiveOptions(s, t, inst).length || (quickGuard(s, t, inst) && responseOptions(s, t, inst).length && braceSaves(s, t, inst)) || (nothingSudden(s, t, inst) && seesItComing(s, t, inst) && responseOptions(s, t, inst).length));   // SS2: a speedster with Guard or a dodge to spend counts too
      // Deception, the other way: a line that looks like a field finds a defender who would have walled it offering
      // nothing. It lands; the defender sees what it really was, and is not fooled by this deceiver again this battle.
      for (const t of targets) { const shown = shownDelivery(s, t, inst);
        if (defenders.includes(t) || shown === inst.delivery || !(reactiveOptions(s, t, inst, true).length || (quickGuard(s, t, inst, true) && braceSaves(s, t, inst)))) continue;
        ((s.seenThrough ||= {})[t.id] ||= {})[a.id] = s.round;
        log(s, { kind: "insight", actor: t.id, target: a.id, text: `${t.name} reads ${a.name}'s ${inst.name} as a ${shown} attack and lets it come: it was a ${inst.delivery} shot. Not again.`,
          why: ["Deception: the attack looked like something no answer of theirs could stop. Fooled once, they read this deceiver's attacks as they are for the rest of the battle."] });
      }
      if (!defenders.length) return false;
      s.phase = "response";
      s.pending = { inst, attacker: a.id, defenders: defenders.map((t) => t.id), responded: [], lookedAway: [], announcedTiles: inst.tiles, reactive: true };
      log(s, { kind: "incoming", actor: a.id, tiles: inst.tiles, text: `${defenders.map((t) => t.name).join(", ")} see${defenders.length === 1 ? "s" : ""} ${a.name}'s ${inst.name} coming.`,
        why: [`Reactive defense: ${SA(s) ? "an attack" : "a ranged attack"} you can see coming can be answered with a reactive technique${SA(s) ? ", and from right beside you with some of them" : ""} (one reaction a round).`,
          ...(defenders.some((t) => responseOptions(s, t, inst).some((o) => o.quick)) ? [`Quick Guard: anyone who sees it coming, near or far, may brace for ×${SA(s).guard} damage from this one attack (the round's reaction).`] : []),
          ...defenders.filter((t) => shownDelivery(s, t, inst) !== inst.delivery).map((t) => `To ${t.name} it looks like a ${shownDelivery(s, t, inst)} attack.`),
          ...defenders.filter((t) => nothingSudden(s, t, inst)).map((t) => { const k = responseOptions(s, t, inst).map((o) => o.kind); return k.includes("guard") ? `Nothing is sudden to ${t.name}: at speed they see a shot coming at any range, so Guard${k.includes("reposition") ? " and a dodge are" : " is"} open too (one reaction a round).` : null; }).filter(Boolean)] });
      skipUnable(s);
      return true;
    }
    // Guest's Portion (SH2): the reaction IS the technique — pay like an answer, mark the interception, no resolveAbility (nothing to cast).
    function castPortion(s, d, opt, attack) {
      const m = H.manifest(s, d, opt.ability);
      const now = d.id === currentId(s);
      const tax = starReactionTax(s, d, attack?.owner), apCost = answerAp(s, m) * tax;
      const noLf = lfRefuse(d, m); if (noLf) return noLf;
      d.pf -= m.cost;
      lfPay(s, d, m);
      if (now) { d.tempo -= apCost; d.tempoSpent = (d.tempoSpent || 0) + apCost; } else if (!hasAgility(d, s)) d.tempoDebt = (d.tempoDebt || 0) + apCost;
      const crescendoAnswer = H.Inspiration.crescendoAnswer(s, d);
      if (crescendoAnswer) H.Inspiration.crescendoAnswerUsed(d); else d.reaction -= 1;
      s.stats.abilityUses[opt.ability] = (s.stats.abilityUses[opt.ability] || 0) + 1;
      log(s, { kind: "respond", actor: d.id, response: "technique", ability: opt.ability, apCost,
        text: `${d.name} answers ${attack.name} with ${m.name} (${crescendoAnswer ? "Crescendo: no reaction spent" : "reaction spent"}; ${m.cost} ΦF, ${apCost} AP ${now ? "spent now" : "charged as next-turn tempo debt"}).` });
      H.chargeUltimate(s, d, m.concept, `Using ${m.name} as a reaction.`, 0, 1, false, H.borrowedCharges(d, m));
      const ally = s.actors[opt.portionFor];
      if (ally && !ally.defeated) ally.status.intercept = { by: opt.portionGuest, uses: 1, until: ally.ownerTurns, range: 4 };
      (s.pending.answers ||= []).push({ defender: d.id, ability: opt.ability });
    }
    function castReaction(s, d, opt, attack) {
      if (opt.ability === "throw_a_line") {
        const mate = s.actors[opt.coverFor];
        d.reaction -= 1;
        mate.status.anchor ||= { label: "Anchor", owner: mate.id, expiresAt: mate.ownerTurns + 1, lineBy: d.id };
        attack.thrownLine = { owner: d.id, target: mate.id };
        log(s, { kind: "respond", actor: d.id, target: mate.id, ability: opt.ability, response: "technique", apCost: 0,
          text: `${d.name} uses Throw a Line to steady ${mate.name}, spending one reaction.` });
        return;
      }
      if (H.ab(opt.ability)?.answer) return castAnswer(s, d, opt, attack);
      if (opt.ability === "guestPortion") return castPortion(s, d, opt, attack);
      const m = H.manifest(s, d, opt.ability);
      if (opt.instrumentInspiration) m.instrumentInspiration = true;   // JI1: the reactive Inspiration bend rides the manifest, like the own-turn pre-branch in actions-technique.js
      const t = H.target(s, d, m, ...(opt.coverFor ? [d.x, d.y] : opt.target), opt.instrumentInspiration ? { instrumentInspiration: true } : {});   // W1c cover: the option names the ally's tile, but the self-targeted manifest re-validates at the holder (the offer itself already seated the ally)
      if (!t.ok) return t.error;
      const noLf = lfRefuse(d, m); if (noLf) return noLf;
      const now = d.id === currentId(s);
      const tax = starReactionTax(s, d, attack?.owner), apCost = answerAp(s, m, d, attack) * tax;
      d.pf -= m.cost;
      lfPay(s, d, m);
      if (now) { d.tempo -= apCost; d.tempoSpent = (d.tempoSpent || 0) + apCost; } else if (!hasAgility(d, s)) d.tempoDebt = (d.tempoDebt || 0) + apCost;
      const crescendoAnswer = H.Inspiration.crescendoAnswer(s, d);   // a Crescendo's answer bend: this answer spends no reaction and is not rushed
      if (crescendoAnswer) H.Inspiration.crescendoAnswerUsed(d); else d.reaction -= 1;
      ClassRuntime?.auditor.committed(s,d,{...m,id:opt.ability},H);
      if (m.oncePerTurn) (d.onceTurns ||= {})[opt.ability] = d.ownerTurns;   // the once stamps, as engine/actions-technique.js writes them on the own-turn path (R-20261124-06: a worn soul's lent art used as a reaction)
      if (m.oncePerBattle) (d.onceBattle ||= {})[opt.ability] = true;
      s.stats.abilityUses[opt.ability] = (s.stats.abilityUses[opt.ability] || 0) + 1;
      log(s, { kind: "respond", actor: d.id, response: "technique", ability: opt.ability, tiles: t.tiles, apCost,
        text: `${d.name} answers ${attack.name} with ${m.name} (${crescendoAnswer ? "Crescendo: no reaction spent" : "reaction spent"}; ${m.cost} ΦF, ${apCost} AP ${now ? "spent now" : "charged as next-turn tempo debt"}).`,
        why: ["Reactive defense: one reaction a round. After it, the rest you endure.", ...(tax > 1 ? [`Genre-Defining Performance: ×${tax} AP to answer the star.`] : [])] });
      H.chargeUltimate(s, d, m.concept, `Using ${m.name} as a reaction.`, 0, 1, false, H.borrowedCharges(d, m), H.sealMulFor(d, opt.ability));   // Tea T1: before resolveAbility spends the ink
      resolveAbility(s, d, { ...m, owner: d.id, origin: [d.x, d.y], sourceHeight: H.heightAt(s, d.x, d.y), mult: 1, tiles: t.tiles, announcedTiles: t.tiles, targets: t.targets || [], aim: t.aim || opt.target, reaction: true });   // a re-aimed big target (targeting.js) keeps its aim
      (s.pending.answers ||= []).push({ defender: d.id, ability: opt.ability });
      // Rushed: it catches only rules.reactiveDefense.rushed of a hit (damage.js lineStop / targetInteractions, resolve.js).
      // Perfect (Mala, 2026-10-17): now and then the answer is exactly right and catches everything, as a prepared one does.
      // Never rolled in a preview, so the AI cannot foresee its luck; focus traits (kMul: Perfect Concentration ×3) scale it.
      const PR = RD(s).perfect, kMul = (d.traits || []).reduce((n, t) => n * (H.insightRules?.data?.traits?.[typeof t === "string" ? t : t?.id]?.kMul ?? 1), 1);
      const pPerfect = PR && !s.preview ? Math.min(PR.cap ?? 1, PR.chance * kMul) : 0;
      const perfect = pPerfect > 0 && H.seededChance(`${s.seed}:perfect:${d.id}:${s.round}:${(s.perfectN = (s.perfectN || 0) + 1)}`) < pPerfect;
      if (perfect) log(s, { kind: "respond", actor: d.id, perfect: true, ability: opt.ability, text: `A perfect answer: ${d.name}'s ${m.name} meets ${attack.name} exactly.`,
        why: [`Perfect reactions: ${Math.round(pPerfect * 100)}% for ${d.name}${kMul !== 1 ? ` (focus ×${+kMul.toFixed(2)})` : ""}. It catches everything, as if prepared.`, ...(m.effect === "parry" ? [`A perfect ${m.name} that catches the hit earns Inspiration.`] : [])] });
      // Fired from behind cover, a line is seen late: an ordinary answer catches less (rules.reactiveDefense.fromCover).
      const coverAlly = opt.coverFor ? s.actors[opt.coverFor] : null;   // W1c cover: the ward answers at the ally, so the shot is read from the ally's tile
      const hidden = !perfect && attack?.delivery === "line" && RD(s).fromCover && H.shooterCover?.(s, s.actors[attack.owner], (coverAlly || d).x, (coverAlly || d).y) > 0;
      if (hidden) log(s, { kind: "respond", actor: d.id, fromCover: true, text: `${s.actors[attack.owner]?.name} fired from cover: ${d.name} sees it late.`, why: [`A rushed answer to a shot from cover catches ${Math.round(RD(s).fromCover.rushed * 100)}%, not ${Math.round((RD(s).rushed ?? 1) * 100)}%. A perfect answer still catches everything.`] });
      if (crescendoAnswer) log(s, { kind: "respond", actor: d.id, crescendo: true, ability: opt.ability, text: `${d.name}'s Crescendo: the answer is not rushed and no reaction is spent.`, why: ["A Crescendo's answer bend (HOTBUILDS.md 1c): it catches everything, as if prepared."] });
      const fixedPrimed = (opt.ability === "fixedGaze" || opt.ability === "purpleLitany") && (H.fixedFoes?.(s, d) || [H.fixedFoe?.(s, d)]).includes(attack?.owner);   // primed: the shooter is a Fixed foe — either mark (W1c); the ward fires whole (like perfect) and the shooter loses its rhythm
      const auditPrimed=opt.ability==="objection" && d.status?.auditPrimed?.until>d.ownerTurns;
      const sunPrimed = opt.ability === "sunWard" && !!H.States?.sunWardPrimed?.(s, d, attack);   // Sun Ward, primed (Treasure Hunter TH1b): the shooter stands on a tile his own live Survey rumor names, so the ward is whole
      if (sunPrimed) log(s, { kind: "respond", actor: d.id, target: attack.owner, ability: opt.ability, primed: true, text: `${d.name} had ${s.actors[attack.owner]?.name}'s tile marked: the Sun Ward meets ${attack.name} whole.`, why: ["Sun Ward, primed: the shooter stands on a tile his own live Survey rumor names, so the ward is not rushed."] });
      const wardPrimed = opt.ability === "wardField" && !!ClassRuntime?.shardback?.primed(s, d, s.actors[attack?.owner]);   // Ward Field, primed (Shardback F5b, the Cash): the shooter stands on her thorn soil, so the ward is whole and she cashes 1 Inspiration
      if (wardPrimed) { log(s, { kind: "respond", actor: d.id, target: attack.owner, ability: opt.ability, primed: true, text: `${s.actors[attack.owner]?.name} shoots from ground ${d.name} graded: the Ward Field meets ${attack.name} whole.`, why: ["Ward Field, primed: the shooter stands on her thorn soil (a tile she graded this battle), so the ward is not rushed, and she cashes 1 Inspiration (once a round)."] }); H.Inspiration.cash(s, d, "My ground."); }
      const atkIsGreedigut = (u) => !!u && (u.boss === "greedigut" || u.character === "greedigut");
      const ossifiedPrimed = opt.ability === "ossifiedWard" && (atkIsGreedigut(s.actors[attack?.owner]) || s.actors[attack?.owner]?.prey?.by === d.id);   // Ossified Ward, primed (Eldritch F6, R-20261122-68): the shooter is Greedigut, or a foe she marked as prey — so the ward is whole, even rushed
      if (ossifiedPrimed) { d.ossifiedRound = s.round; log(s, { kind: "respond", actor: d.id, target: attack.owner, ability: opt.ability, primed: true, text: `${s.actors[attack.owner]?.name} hunts where ${d.name} hunts: the Ossified Ward meets ${attack.name} whole.`, why: ["Ossified Ward, primed: the shooter is Greedigut or her marked prey, so the ward is not rushed."] }); }
      if (opt.ability === "ossifiedWard") { d.ossifiedRound = s.round; s.barriers.push({ id: "b" + (++s.seq), owner: d.id, x: d.x, y: d.y, concept: "brittle", duration: 1, expiresAt: d.ownerTurns + 1, passable: true, blocksMove: false, blocksSight: false, linePassable: true, coverFraction: 0 }); log(s, { kind: "respond", actor: d.id, ability: opt.ability, tiles: [[d.x, d.y]], text: `Bone shards settle where ${d.name} stands: a brittle tile of hers until her next turn.`, why: ["Ossified Ward: the answered shot leaves a brittle tile behind, once a round."] }); }
      const caught = perfect || crescendoAnswer || fixedPrimed || auditPrimed || sunPrimed || wardPrimed || ossifiedPrimed ? 1 : hidden ? RD(s).fromCover.rushed : RD(s).rushed ?? 1;
      if(opt.ability==="objection"){ClassRuntime.auditor.sustain(s,d,attack,{...opt,caught},H);delete d.status.auditPrimed;}
      if (opt.ability === "plateChoir") ClassRuntime.law.choirSustain(s, d, attack, { ...opt, caught }, H);   // F3: store the Choir; tax a named attacker
      if (opt.ability === "wardField") ClassRuntime?.shardback?.wardBerm(s, d, s.actors[attack?.owner], H, log);
      if (opt.ability === "smize") ClassRuntime?.dancer?.smizeAnswer(s, d, s.actors[attack?.owner], H);   // Burlesque Dancer SA4c: the answer Spotlights the shooter   // F5a: the berm rises toward the shooter
      if (fixedPrimed) { const atk = s.actors[attack.owner]; const litany = opt.ability === "purpleLitany"; const gazeName = litany ? "Purple Litany" : "Fixed Gaze"; if (atk && !atk.defeated) { atk.status.offTempo = { banned: attack.ability, expiresAt: (atk.ownerTurns ?? 0) + 2, by: d.id }; log(s, { kind: "respond", actor: d.id, target: atk.id, ability: opt.ability, primed: true, text: litany ? `${d.name}'s Purple Litany meets ${atk.name}'s ${attack.name} whole: the dome holds. ${atk.name} is off-tempo: ${H.ab?.(attack.ability)?.name || attack.ability} is forbidden for a round.` : `${d.name}'s Fixed Gaze meets ${atk.name}'s ${attack.name} whole: the held image holds. ${atk.name} is off-tempo: ${H.ab?.(attack.ability)?.name || attack.ability} is forbidden for a round.`, why: [`${gazeName}, primed: the Fixed foe's shot meets the whole ward, and the shooter cannot repeat the technique for a round.`] }); } H.Inspiration?.cash(s, d, litany ? "Look." : "Stay."); }   // W1c: a primed gaze cashes (the Hypnotist's line; Bishop F4 cashes "Look."; the round-cap and Inspiration cap live in cash)
      if (m.effect === "parry" && d.status.parry) { const pn = d.status.parry.name || "Rebound"; Object.assign(d.status.parry, crescendoAnswer ? { reacted: true, label: `${pn} (Crescendo)` } : perfect ? { reacted: true, perfect: true, label: `${pn} (perfect)` } : { reacted: true, rushed: caught, label: `${pn} (rushed)` }); }   // armed by the reaction: catching this hit costs no second one
      if (m.effect === "membrane" && d.status.membrane && !perfect && !crescendoAnswer) Object.assign(d.status.membrane, { rushed: caught, label: "Membrane (rushed)" });
      if (m.effect === "barrier" && m.range === 0 && d.status.ward && !opt.coverFor) d.status.ward.protection = Math.round(d.status.ward.protection * caught);
      if (m.effect === "archivistWard" && d.status.ward?.sleeveReaction) {   // Šammu SN1a2: the rushed Sleeve catches a share of its 12 (prepared 12, rushed 6, from cover 3, perfect 12); the ward resolves against this hit and keeps its native expiry
        const w = d.status.ward; delete w.sleeveReaction;
        const full = w.protection; w.protection = Math.round(full * caught);
        if (w.protection <= 0) { d.status.ward = null; log(s, { kind: "respond", actor: d.id, ability: opt.ability, text: `${d.name}'s rushed Protective Sleeve spends itself whole against ${attack.name}.`, why: [`A rushed answer catches ${Math.round(caught * 100)}% of ${full} protection: nothing is left to hold.`] }); }
        else if (caught < 1) log(s, { kind: "respond", actor: d.id, ability: opt.ability, text: `${d.name}'s rushed Protective Sleeve meets ${attack.name} with ${w.protection} of ${full} protection.`, why: [`A rushed answer catches ${Math.round(caught * 100)}% (prepared catches all; a perfect answer catches everything).`] });
      }
      if (opt.coverFor && m.effect === "barrier" && m.range === 0) { const ally = s.actors[opt.coverFor];   // W1c cover: project the image's protection onto the ally for the one shot; the held image itself is untouched, the ally books whatever gets through
        if (ally && !ally.defeated && !ally.status?.ward) { ally.status.ward = { label: opt.ability === "purpleLitany" ? "Projected dome" : "Projected gaze", owner: d.id, protection: Math.round((d.status.ward?.protection || 0) * caught), expiresAt: (ally.ownerTurns ?? 0) + 1, gazeCover: true };
          log(s, { kind: "respond", actor: d.id, target: ally.id, ability: opt.ability, text: opt.ability === "purpleLitany" ? `${d.name} stands the dome over ${ally.name}: ${ally.status.ward.protection} protection against the one shot.` : `${d.name} stands the image over ${ally.name}: ${ally.status.ward.protection} protection against the one shot.`, why: [`Cover: the ${opt.ability === "purpleLitany" ? "dome" : "image"}'s ${d.status.ward?.protection ?? 0} protection fires ${perfect || fixedPrimed ? "whole (primed)" : "rushed"} over an unwarded ally.`] }); } }
      if (m.effect === "barrier" && m.range !== 0 && !perfect && !crescendoAnswer) { const b = H.barrierAt(s, opt.target[0], opt.target[1]); if (b) b.rushed = caught; }
    }

    // ── announced ultimates: defensive window (spec §8) ────────────────────
    function responseOptions(s, d, inst) {   // Tandem T1: a tandem is offered only the answers its leash and strain allow
      const out = responseOptionsAll(s, d, inst), T = H.summonRules?.Tandem;
      return T?.of(d) ? out.filter((o) => !T.responseRefusal(s, d, o, dist)) : out;
    }
    const noDodge = (s, d) => { const held = H.dodgeHold(s, d); return held ? `No dodge. ${held}` : null; };
    function gradeDodgeOptions(s, d, inst) {
      if (!d || d.defeated || d.reaction <= 0 || d.soulless || d.husk || d.awakened || H.Instinct.lying(d) || (H.Injury?.gradeOf(d, "head") || 0) === 2 || d.status?.buried || H.HeldFire.handsFull(d) || H.dodgeHold(s, d)) return [];
      const cost = H.Injury.dodgeCost(s, d, dodgeCostFor(s, d, inst.owner));
      if (d.id === currentId(s) ? (s.gradeClosingTempo ?? d.tempo) < cost : !hasAgility(d, s) && (d.tempoDebt || 0) + cost > s.rules.maxTempoDebt) return [];
      const reach = H.Injury.dodgeReach(s, d), pathsHere = paths(s, d.x, d.y, reach, "move"), raised = new Set(inst.raised.map(([x,y]) => key(x,y)));
      const opts = [];
      for (const [k, n] of pathsHere.dist) if (n > 0 && !raised.has(k)) opts.push({ kind: "reposition", to: k.split(",").map(Number), safe: true, apCost: cost });
      for (const [bx, by] of inst.banks) {
        const k = key(bx, by); if (raised.has(k) || opts.some(o => o.to[0] === bx && o.to[1] === by) || H.actorAt(s,bx,by) || H.tileAt(s,bx,by).blocksMove || H.barrierAt(s,bx,by)) continue;
        for (const [at, n] of pathsHere.dist) { const [px, py] = at.split(",").map(Number); if (n < reach && Math.abs(px-bx)+Math.abs(py-by) === 1 && H.heightAt(s,bx,by)-H.heightAt(s,px,py) === 2) { opts.push({kind:"reposition",to:[bx,by],safe:true,apCost:cost}); break; } }
      }
      return opts;
    }
    function gradingModule() { return H.structures || (typeof module === "object" && module.exports ? require("../terrain/structures.js") : globalThis.ConceptCombatStructures); }
    function beginGradeSettle(s, a) {
      const changed = s.gradingChanged; s.gradingChanged = [];
      for (const loss of H.Sites?.disturb(s, changed) || []) log(s, { kind: "siteDisturbed", side: loss.side, tiles: [loss.at], text: "Context lost through disturbance." });
      const plan = gradingModule().settleGrades(s.arena, changed);
      if (!plan.slumps.length) { s.gradeClosingTempo = null; endTurn(s); return; }
      const raised = plan.slumps.map(e => e.to), banks = plan.slumps.map(e => e.from);
      const inst = { gradeCollapse: true, owner: a.id, name: "Collapsing ground", tiles: raised, announcedTiles: raised, raised, banks, plan };
      const eligible = [...new Set(s.order)].map(id => s.actors[id]).filter(d => d && !d.defeated && H.footprint(d).length === 1 && raised.some(([x,y]) => d.x===x && d.y===y) && !(d.status?.dugOut?.until >= d.ownerTurns));
      if (s.preview || !eligible.length) { finishGradeSettle(s, a, inst); return; }
      s.phase = "response"; s.pending = { inst, attacker: a.id, defenders: eligible.map(d => d.id), responded: [], lookedAway: [], announcedTiles: raised };
      log(s, { kind: "collapseWarning", actor: a.id, tiles: raised.concat(banks), text: "The ground starts to give way." });
      skipUnable(s);
    }
    function freeGradeBurial(s, unit, atTurnStart = false) {
      if (!unit.status?.buried) return;
      unit.status.buried = null; unit.status.dugOut = { until: unit.ownerTurns + (atTurnStart ? 0 : 1) };
      if (!s.preview) log(s, { kind: "freed", actor: unit.id, tiles: [[unit.x, unit.y]], text: `${unit.name} climbs free of the fallen earth.` });
    }
    function finishGradeSettle(s, a, inst) {
      for (const step of inst.plan.slumps) {
        const [hx,hy]=step.from,[lx,ly]=step.to;
        s.arena.height[hy][hx]--; s.arena.height[ly][lx]++;
        if (step.crumble) { s.arena.map[hy] = s.arena.map[hy].slice(0,hx)+"*"+s.arena.map[hy].slice(hx+1); if (!s.preview) log(s,{kind:"crumble",actor:a.id,tiles:[step.from],text:`Hard ground at (${hx},${hy}) breaks into rubble.`}); }
        if (!s.preview) log(s,{kind:"collapse",actor:a.id,tiles:[step.from,step.to],material:step.material,text:`Ground slumps from (${hx},${hy}) into (${lx},${ly}).`});
        const d=H.actorAt(s,lx,ly);
        if (!d || d.defeated || H.footprint(d).length !== 1 || d.status?.dugOut?.until >= d.ownerTurns) continue;
        const damages=s.rules.grading.burial.damage, amount=damages[step.material] || 4, old=d.status.buried;
        const material=old && (damages[old.material] || 4) >= amount ? old.material : step.material;
        d.status.buried={material,since:old?.since ?? d.ownerTurns,freeAt:old?.freeAt ?? d.ownerTurns+3,by:a.id};
        if (!s.preview) { H.hit(s,{id:"collapse",name:"Falling earth",side:"wild"},d,null,damages[material] || 4,["Burial by collapsing ground."],{label:"Burial",damageType:"nigredo"}); log(s,{kind:"buried",actor:a.id,target:d.id,tiles:[[lx,ly]],material,text:`${d.name} is buried under ${material}.`}); }
      }
      if (!s.preview) H.corpseSweep?.(s);
      s.gradeClosingTempo = null;
      if (!s.outcome) endTurn(s);
    
    }
    // Kenjutsu K2 (R-20261213-125): the stance already does what a Guard would do to this one, and the window says so before the reaction is spent.
    function stanceCovers(s, d, inst) {
      const stance = d.status?.stance; if (!stance) return false;
      return !!inst.grab || (!inst.bypassGuard && H.lines.attackLine(s, s.actors[inst.owner], d, inst) === stance.line);
    }
    // The game stops for a grab, as it does for an announced or a delayed attack (R-20261213-125): Guard, get clear, or let it come. A plain
    // Strike stops for nothing. Opened with the stances by K5 (rules.stance.on). Previews skip it: the AI weighs a grab by its odds.
    function openGrabWindow(s, a, t) {
      if (!s.rules.stance?.on || s.preview || s.pending || t.reaction <= 0 || (H.Injury?.gradeOf(t, "head") || 0) === 2) return false;
      const reach = s.rules.grapple.range, tiles = [];
      for (let y = a.y - reach; y <= a.y + reach; y++) for (let x = a.x - reach; x <= a.x + reach; x++) if (H.inside(s, x, y) && dist(s, a.x, a.y, x, y) <= reach) tiles.push([x, y]);
      const inst = { grab: true, owner: a.id, target: t.id, name: "Grapple", ability: null, delivery: "contact", tiles, announce: `${a.name} reaches for a hold.` };
      if (!responseOptions(s, t, inst).length) return false;
      s.phase = "response";
      s.pending = { inst, attacker: a.id, defenders: [t.id], responded: [], lookedAway: [], announcedTiles: tiles };
      log(s, { kind: "incoming", actor: a.id, target: t.id, tiles: [[t.x, t.y]], text: `${a.name} reaches for a hold on ${t.name}.`, why: [`${t.name} may spend the reaction to Guard, which makes the hold harder, or to dodge out of reach.`] });
      return true;
    }
    // Morton's Fork (Formal Rabbit FR3): when the player could take either horn, the battle waits for them to pick. It is a price and not a
    // defence, so it costs no reaction. Only the player is asked: everybody else, and every preview, takes the cheaper horn at once.
    // So does an echoed Fork (performers.js borrowPerform): it can land while a turn is still starting, which mustn't stop halfway.
    function openForkWindow(s, a, foe, source) {
      if (s.preview || s.pending || source.performanceEcho || (foe.id !== "player" && foe.soulOf !== "player")) return false;
      s.phase = "response";
      s.pending = { inst: { hornChoice: true, owner: a.id, target: foe.id, name: source.name, tier: source.tier, ability: source.ability, tiles: [[foe.x, foe.y]] }, attacker: a.id, defenders: [foe.id], responded: [], lookedAway: [], announcedTiles: [[foe.x, foe.y]] };
      return true;
    }
    function responseOptionsAll(s, d, inst) {
      if (inst.hornChoice) return H.States.forkHorns(s, s.actors[inst.owner], d);
      if (inst.gradeCollapse) return gradeDodgeOptions(s, d, inst);
      if (H.Instinct.lying(d)) return [];   // a lying unit has no response window
      if(inst.audienceOnly) return d.reaction>0?[{kind:"lookAway"}]:[];
      if (d.soulless || d.husk || d.awakened) return [];   // a soulless body cannot answer: the window skips it instead of waiting on it (Mala's log, 2026-10-26). A woken structure has no reactions either.
      if (inst.submissionFinish) return d.reaction > 0 && !d.soulless ? [{ kind: "breakHold", apCost: s.rules.submission.finishBreakAp }] : [];   // Submission finish: break the hold, or submit
      if((d.lastTechniqueConcept==="focus"||d.focus?.earned)&&d.focus&&d.focus.target!==inst.owner)return [];
      if(d.status.attention&&d.status.attention.target!==inst.owner)return [];
      if (inst.directHit || s.film?.kind === "banquet" || s.film?.kind === "cardDuel") return [];   // the Chef's table, Card Game, or Drunken Monkey Style: no guard, no dodge inside
      const freeRead = d.freeReactionVs === inst.owner;
      const reactive = inst.convene || inst.grab || inst.limb ? [] : reactiveOptions(s, d, inst);
      if (s.pending?.rescuers?.includes(d.id)) return reactive.filter(o => o.ability === "throw_a_line");
      const unannounced = s.pending?.inst === inst ? !!s.pending.reactive : !s.pending && !inst.announced;   // a delayed attack's landing keeps the full Guard and the dodge
      if (unannounced && !nothingSudden(s, d, inst)) { const quick = quickGuard(s, d, inst); if (quick && (s.pending?.inst !== inst || braceSaves(s, d, inst))) return [quick, ...reactive]; }
      if (s.pending?.reactive && !nothingSudden(s, d, inst)) return reactive;   // unannounced: only a reactive technique answers it (a blurred speedster answers it in full: SS2)
      if (d.reaction <= 0 && !freeRead) return [];
      const watching = H.HeldFire.handsFull(d);   // Overwatch (Muse-2): the held reaction is spent — no guard, no dodge (reactive techniques still answer)
      const opts = watching || inst.convene ? [] : [{ kind: "guard", ...(stanceCovers(s, d, inst) ? { covered: d.status.stance.label } : {}) }];
      if (!watching && inst.ability === "arrest" && !d.status?.kneeling && (!H.Dispatch || H.Dispatch.wantsTrial(s, d))) opts.push({ kind: "kneel" });   // answer cuffs by kneeling: claim trial (only while the docket is open; loop 1a17c856419)
      const P = paths(s, d.x, d.y, H.Injury.dodgeReach(s, d), "move");
      const area = new Set((s.pending?.announcedTiles || inst.announcedTiles || inst.tiles).map((t) => key(t[0], t[1])));
      const dodgeAp = Math.ceil(H.Injury.dodgeCost(s, d, dodgeCostFor(s, d, inst.owner)) * (H.slimedCostMul ? H.slimedCostMul(s, d) : 1));   // C15: Restless dodges for less; GDP taxes dodges off the star's attacks; slime prices the dodge but holds do not (loop#1a250f6c82c)
      const held = H.dodgeHold(s, d), canPayDodge = !held && (d.id === currentId(s) ? d.tempo >= dodgeAp : hasAgility(d, s) || (d.tempoDebt || 0) + dodgeAp <= s.rules.maxTempoDebt);   // a hold on the body stops the dodge and the throw (R-20261227-58); godly agility: debt-free off-turn
      const atk = s.actors[inst.owner];
      if (!watching && canPayDodge) for (const [k, n] of P.dist) if (n > 0) {
        const [x, y] = k.split(",").map(Number);
        const safe = inst.convene ? !H.Courtroom.inCourtReach(s, H, atk, x, y) : !area.has(k);
        if (safe || !freeRead) opts.push({ kind: "reposition", to: [x, y], safe, apCost: dodgeAp });
      }
      if (inst.convene) return opts;
      const throwAp = Math.ceil(H.Injury.dodgeCost(s, d, H.speedDodge(s, d, 50 * starReactionTax(s, d, inst.owner))) * (H.slimedCostMul ? H.slimedCostMul(s, d) : 1));   // a dodge-throw is a dodge: maimed legs double it too, and a blurred speedster's is as free as their dodge; slime prices the throw but holds do not (loop#1a250f6c82c)
      const canPayThrow = hasReflexes(d) && !held && atk && !atk.defeated && (d.id === currentId(s) ? d.tempo >= throwAp : (d.tempoDebt || 0) + throwAp <= s.rules.maxTempoDebt);
      if (!watching && canPayThrow && !H.Presence?.aimRefusal(d, atk)) for (const [k, n] of P.dist) if (n > 0) { const [x, y] = k.split(",").map(Number); const safe = !area.has(k);
        if ((safe || !freeRead) && dist(s, x, y, atk.x, atk.y) <= 6) opts.push({ kind: "dodgeThrow", to: [x, y], safe, apCost: throwAp }); }
      return opts.concat(reactive);
    }
    function openResponseWindow(s, a, inst, d) {
      const announcedTiles = inst.announcedTiles || inst.tiles;
      const defenders = inst.audienceOnly ? inst.audienceIds.map(id=>s.actors[id]).filter(Boolean) : opponentsOn(s, a, announcedTiles, false).filter((t) => !H.Instinct.lying(t));   // a lying unit gets no response window
      s.phase = "response";
      s.pending = { inst, attacker: a.id, defenders: defenders.map((t) => t.id), responded: [], lookedAway: [], announcedTiles };
      if (inst.timing !== "delayed" && d.timing !== "delayed") {
        const rescuers = lineRescuers(s, inst, defenders);
        if (rescuers.length) {
          s.pending.rescuers = rescuers;
          s.pending.defenders.push(...rescuers);
        }
      }
      const message = inst.deception ? `I can only reach ${inst.claimedRange} tiles.` : d.announce || `Here comes ${inst.name}.`;
      log(s, { kind: "announce", actor: a.id, tiles: announcedTiles, text: inst.audienceOnly ? `${a.name} performs ${inst.name} for an audience.` : `${a.name} ${["ANNOUNCES", "ANNOUNCES", "EXPLAINS", "SHOWS EVERYTHING OF"][inst.revelation || 1]} ${inst.name}: “${message}”`,
        why: [inst.audienceOnly ? "Only the named target receives the technique. Each visible audience member may spend a reaction to look away before the signal affects them." : inst.deception ? `Declared reach: ${inst.claimedRange} tiles. The amber envelope marks the announced threat area.` : inst.cardRip ? "A hidden card, torn open by an Observe: announced like an attack but with no power boost, and the Observer may answer it." : `${d.tier === "ultimate" || inst.tier === "ultimate" || inst.summonUltimateOrder ? "Announced ultimate" : "Announced attack"} ×${inst.revelationMul ?? s.rules.announceMultiplier}${(inst.revelation || 1) > 1 ? ` (${s.rules.revelation.names[inst.revelation]}: the more you give away, the harder it hits, and the more a reader can use)` : ""} (applied once). Committed area and cost are fixed now.`,
          ...defenders.map((t) => inst.directHit ? `${t.name} cannot answer it: too unpredictable (direct hit).` : H.HeldFire.handsFull(t) ? `${t.name} holds Overwatch: no Guard or dodge while watching.` : H.dodgeHold(s, t) && (t.reaction > 0 || t.freeReactionVs === a.id) ? `${t.name} may respond with Guard, but not a dodge. ${H.dodgeHold(s, t)}` : t.freeReactionVs === a.id ? `${t.name} read the tell: the reaction is free; dodging still costs ${apWords(Math.ceil(H.Injury.dodgeCost(s, t, dodgeCostFor(s, t, a.id)) * (H.slimedCostMul ? H.slimedCostMul(s, t) : 1)), "")}.` : t.reaction > 0 ? `${t.name} may respond: Guard, or dodge up to ${H.Injury.dodgeReach(s, t)} tiles for ${apWords(Math.ceil(H.Injury.dodgeCost(s, t, dodgeCostFor(s, t, a.id)) * (H.slimedCostMul ? H.slimedCostMul(s, t) : 1)), " (owed next turn if responding off-turn)")}.${hasReflexes(t) ? ` Insane Reflexes: a dodge-throw (${apWords(Math.ceil(H.Injury.dodgeCost(s, t, H.speedDodge(s, t, 50 * starReactionTax(s, t, a.id))) * (H.slimedCostMul ? H.slimedCostMul(s, t) : 1)), "")}, land within 6 of the attacker) also answers.` : ""}` : `${t.name} has no reaction left this round: no response.`)] });
      const drAnn = (s.dreamRecent ||= {}); drAnn.announcements = (drAnn.announcements || 0) + 1;   // ambient dreams hear announcements
      skipUnable(s);
    }
    function openCourtResponse(s, a, accusedId) {
      const t = s.actors[accusedId], tiles = [[t.x, t.y]];
      const inst = { convene: true, owner: a.id, accusedId, name: "Convene the Court", tiles, delivery: "placed" };
      s.phase = "response";
      s.pending = { inst, attacker: a.id, defenders: [accusedId], responded: [], lookedAway: [], announcedTiles: tiles };
      log(s, { kind: "announce", actor: a.id, target: accusedId, tiles,
        text: `${a.name} calls ${t.name} before the bench: “The court is in session.”` });
      skipUnable(s);
    }
    function skipUnable(s) {
      const p = s.pending;
      while (p && p.responded.length < p.defenders.length) {
        const id = p.defenders[p.responded.length]; const d = s.actors[id];
        if (!H.Kaipo?.is(d) && responseOptions(s,d,p.inst).length && (d.reaction > 0 || d.freeReactionVs === p.inst.owner) && !d.defeated && (H.Injury?.gradeOf(d, "head") || 0) !== 2) return;
        p.responded.push(id);
      }
      if (p) closeResponseWindow(s);
    }
    function respond(s, act) {
      const p = s.pending; const id = p.defenders[p.responded.length];
      if (act.actor !== id) return `Waiting for ${s.actors[id].name}'s response.`;
      const d = s.actors[id];
      if (p.inst.hornChoice) {   // "none" lets the cheaper horn be taken
        if (act.response !== "none" && !responseOptions(s, d, p.inst).some((o) => o.kind === act.response)) return "Pay the ΦF or end the benefit.";
        p.horn = act.response; p.responded.push(id); skipUnable(s); return;
      }
      if (d.soulless && act.response !== "none") return "The body lies soulless and cannot answer.";
      if ((H.Injury?.gradeOf(d, "head") || 0) === 2 && act.response !== "none") return "Too dazed to answer (maimed head: no reactions).";
      if (p.rescuers?.includes(d.id) && act.response !== "none" && !(act.response === "technique" && act.ability === "throw_a_line")) return "Throw a Line or let the attack land.";
      if (p.inst.gradeCollapse && !["reposition", "none"].includes(act.response)) return "Dodge clear or take the collapse.";
      if (p.inst.convene && !["reposition", "none"].includes(act.response)) return "Answer the summons by dodging or appearing in court.";
      const freeRead = !p.inst.gradeCollapse && d.freeReactionVs === p.attacker;
      if (p.inst.grab && !["guard", "reposition", "dodgeThrow", "none"].includes(act.response)) return "Answer a grab with Guard or a dodge, or let it come.";
      if (p.inst.limb && !["guard", "reposition", "dodgeThrow", "none"].includes(act.response)) return "Answer the shot with Guard or a dodge, or take it.";
      if (p.inst.submissionFinish && !['breakHold', 'none'].includes(act.response)) return 'Break the hold or tap out.';
      if (act.response === 'breakHold' && p.inst.submissionFinish) { if (d.reaction <= 0) return 'No reaction left to break the hold.'; d.reaction -= 1; d.tempoDebt = (d.tempoDebt || 0) + s.rules.submission.finishBreakAp; p.broke = true; H.slipFree(s, d, `breaks the finishing hold (${s.rules.submission.finishBreakAp} AP owed next turn)`); p.responded.push(id); skipUnable(s); return; }
      if(act.response === "lookAway"&&p.inst.audienceOnly){d.reaction-=1;p.lookedAway.push(id);log(s,{kind:"respond",actor:id,text:`${d.name} looks away from the Actor's performance (reaction spent).`});}
      else if (act.response === "guard" && responseOptions(s, d, p.inst).some((o) => o.quick)) {
        d.reaction -= 1; (p.inst.quickGuard ||= {})[d.id] = SA(s).guard;   // on the attack itself, so it covers this one with all its parts and nothing after it
        log(s, { kind: "respond", actor: id, response: "guard", quick: true, text: `${d.name} braces quickly (quick Guard, reaction spent).` });
      }
      else if (act.response === "guard") {
        if (!freeRead) d.reaction -= 1; else d.freeReactionVs = null;
        const bare = 1 - s.rules.guardMultiplier, cut = H.Interact ? H.Interact.guardCut(s, d.id, bare) : bare;   // IX2: the weapon stand's shield
        d.status.guard = { label: "Guard", owner: d.id, expiresAt: d.ownerTurns + 1, ...(cut > bare ? { multiplier: 1 - cut } : {}) };
        log(s, { kind: "respond", actor: id, text: `${d.name} braces (Guard${freeRead ? ", free reaction" : ", reaction spent"}).` });
      } else if (act.response === "reposition") {
        const opt = responseOptions(s, d, p.inst).find((o) => o.kind === "reposition" && o.to[0] === (act.to || [])[0] && o.to[1] === act.to[1]);
        if (!opt) return noDodge(s, d) || `Dodge costs ${Math.ceil(H.Injury.dodgeCost(s, d, dodgeCostFor(s, d, p.attacker)) * (H.slimedCostMul ? H.slimedCostMul(s, d) : 1))} AP and must be reachable within ${H.Injury.dodgeReach(s, d)} tiles; its debt limit must also allow it.`;
        const dodgeAp = opt.apCost;
        const spendsNow = d.id === currentId(s);
        if (spendsNow) { const available = p.inst.gradeCollapse ? (s.gradeClosingTempo ?? d.tempo) : d.tempo; if (available < dodgeAp) return `Dodge needs ${dodgeAp} AP on this turn (have ${available}).`; if (p.inst.gradeCollapse && s.gradeClosingTempo != null) { s.gradeClosingTempo -= dodgeAp; if (d._heldAtEnd != null) { d._heldAtEnd = Math.max(0, d._heldAtEnd - dodgeAp); d.bankedTempo = Math.max(0, (d.bankedTempo || 0) - dodgeAp); } } else d.tempo -= dodgeAp; d.tempoSpent = (d.tempoSpent || 0) + dodgeAp; }
        else if (!hasAgility(d, s)) d.tempoDebt = (d.tempoDebt || 0) + dodgeAp;   // godly agility: the debt never lands
        if (!freeRead) d.reaction -= 1; else d.freeReactionVs = null;
        d.x = opt.to[0]; d.y = opt.to[1];
        if (opt.safe) ClassRuntime?.dancer?.encore(s, d, s.actors[p.attacker], H);   // Burlesque Dancer SA4c: Encore Call, a dodge out of the attack's reach
        if (opt.safe && !p.inst.gradeCollapse && !p.inst.convene) ClassRuntime?.dancer?.flourish?.(s, d, s.actors[p.attacker], H);   // Burlesque Dancer BS1: Fan Dance flourish on dodge/miss
        if (opt.safe) ClassRuntime?.mma?.counterHoldAnswer(s, d, s.actors[p.attacker], p.inst, H);   // MMA Alternate SA4c2: Counter Hold answers a dodged contact attack
        log(s, { kind: "respond", actor: id, response: "reposition", safe: !!opt.safe, apCost: dodgeAp, text: `${d.name} dodges to (${d.x},${d.y})${p.inst.convene ? (opt.safe ? ", beyond the court’s reach" : ", still in the court’s reach") : (opt.safe ? ", out of the announced area" : ", still inside the area")}; ${dodgeAp ? `${dodgeAp} AP ${spendsNow ? "spent now" : hasAgility(d, s) ? "debt-free (godly agility)" : "charged as next-turn tempo debt"}` : "no action points"}${freeRead ? "; free reaction" : "; reaction spent"}.` });
      } else if (act.response === "dodgeThrow") {
        { const no = H.Presence?.aimRefusal(d, s.actors[p.inst.owner]); if (no) return no; }
        const opt = responseOptions(s, d, p.inst).find((o) => o.kind === "dodgeThrow" && o.to[0] === (act.to || [])[0] && o.to[1] === act.to[1]);
        if (!opt) return noDodge(s, d) || "A dodge-throw needs Insane Reflexes, the attacker within 6 of where you land, and 50 AP (debt limit included).";
        const spendsNow = d.id === currentId(s), throwAp = opt.apCost ?? 50;
        if (spendsNow) { if (d.tempo < throwAp) return `A dodge-throw needs ${throwAp} AP on this turn.`; d.tempo -= throwAp; d.tempoSpent = (d.tempoSpent || 0) + throwAp; }
        else if (!hasAgility(d, s)) d.tempoDebt = (d.tempoDebt || 0) + throwAp;   // godly agility: the debt never lands
        if (!freeRead) d.reaction -= 1; else d.freeReactionVs = null;
        d.x = opt.to[0]; d.y = opt.to[1];
        if (d.status?.concealed) delete d.status.concealed;
        if (opt.safe) ClassRuntime?.dancer?.encore(s, d, s.actors[p.attacker], H);   // Burlesque Dancer SA4c: Encore Call
        if (opt.safe && !p.inst.gradeCollapse && !p.inst.convene) ClassRuntime?.dancer?.flourish?.(s, d, s.actors[p.attacker], H);   // Burlesque Dancer BS1: Fan Dance flourish on dodge/miss
        if (opt.safe) ClassRuntime?.mma?.counterHoldAnswer(s, d, s.actors[p.attacker], p.inst, H);   // MMA Alternate SA4c2
        const atk = s.actors[p.attacker], bleedTurns = 2 + ((s.log.length * 7 + s.round * 13) % 4);   // deterministic 2-5 (this H has no seededChance)
        log(s, { kind: "respond", actor: id, response: "dodgeThrow", safe: !!opt.safe, apCost: throwAp, text: `${d.name} throws mid-dodge to (${d.x},${d.y}) (${throwAp ? `${throwAp} AP${spendsNow ? " spent now" : " charged as next-turn tempo debt"}` : "no action points"}; reaction spent).` });
        if (atk && !atk.defeated) {
          const dealt = hit(s, d, atk, { name: "Shuriken", ability: null, delivery: "line", potency: 6 }, 6, [`${d.name}'s mid-dodge shuriken: 6.`], { label: "Shuriken" });
          // Ward ruling (Mala, 2026-10-18): wards are external — a shuriken that doesn't pierce leaves no bleed.
          if (dealt > 0 && !atk.defeated) { atk.status.bleed = { drain: 2, until: atk.ownerTurns + bleedTurns }; d.status.bloodyHands = { label: "Bloody Hands", owner: d.id, expiresAt: d.ownerTurns + (s.rules.rite?.bloodyHandsTurns ?? 2) }; log(s, { kind: "bleed", actor: atk.id, text: `${atk.name} bleeds (2 LF a turn, ${bleedTurns} turns).` }); }
        }
      } else if (act.response === "technique") {
        const opt = reactiveOptions(s, d, p.inst).find((o) => o.ability === act.ability && o.target[0] === (act.target || [])[0] && o.target[1] === act.target[1] && !!(o.instrumentInspiration) === !!(act.instrumentInspiration));
        if (!opt) return "That technique cannot answer this attack: it must be reactive and affordable, and a wall must stand on the incoming line.";
        const r = castReaction(s, d, opt, p.inst); if (r) return r;
      } else if (act.response === "kneel") {
        if (p.inst.ability !== "arrest") return "Kneeling answers only an arrest.";
        if (d.status?.kneeling) return `${d.name} is already kneeling.`;
        if (!H.Dispatch) return "No court today.";
        if (!H.Dispatch.wantsTrial(s, d)) return "The docket is spent: there is no court left to hear a claim.";   // checked before the reaction is paid (loop 1a17c856419)
        if (!freeRead) { if (d.reaction <= 0) return "No reaction left to kneel with."; d.reaction -= 1; } else d.freeReactionVs = null;
        H.Dispatch.kneel(s, H, d.id);
        d.claimTrial = { by: p.attacker, round: s.round };
        log(s, { kind: "respond", actor: id, response: "kneel", text: `${d.name} kneels and claims trial: the court will hear it.` });
      } else if (act.response === "none") {
        if (freeRead) d.freeReactionVs = null;
        log(s, { kind: "respond", actor: id, text: p.inst.convene ? `${d.name} answers the summons (keeps the reaction).` : `${d.name} takes it without responding (keeps the reaction).` });
      } else return "Respond with guard, reposition, dodgeThrow, kneel, technique or none.";
      ClassRuntime?.magenta?.onRespond?.(s, d, act, p, H);
      p.responded.push(id);
      skipUnable(s);
    }
    // MCR-01: the turn advances only when no window is open and none waits; otherwise the attacker owes the turn end, settled when the stack drains.
    function maybeEndTurn(s, a) {
      H.Law()?.settleJustice(s, H);   // Magistrate MJ1: the Outlaw's act has resolved, and the turn may end below
      if (s.outcome || s.preview || !a || a.tempo > 0 || currentId(s) !== a.id) return;
      if (s.pending || (s.pendingStack || []).length) { s.turnEndOwed = a.id; return; }
      endTurn(s);
    }
    function closeResponseWindow(s) {
      closeInner(s);
      const outer = (s.pendingStack || []).pop();   // MY-04: a reveal-nested window restores the waiting attack instead of ending the turn's business
      if (outer && !s.outcome) {
        if (s.pending) { (s.pendingStack ||= []).push(outer); return; }   // MCR-01: resolution opened a child response; it finishes before the parent restores
        s.pending = outer; s.phase = "response"; skipUnable(s);
      }
      if (!s.pending && !(s.pendingStack || []).length && s.turnEndOwed && !s.outcome && !s.preview) {
        const o = s.actors[s.turnEndOwed]; s.turnEndOwed = null;
        if (o && o.tempo <= 0 && currentId(s) === o.id) endTurn(s);
      }
    }
    function closeInner(s) {
      const p = s.pending; s.pending = null; s.phase = "action";
      const a = s.actors[p.attacker];
      if (p.inst.gradeCollapse) { finishGradeSettle(s, a, p.inst); return; }
      if (p.inst.convene) {
        const result = H.Courtroom.convene(s, H, a.id, p.inst.accusedId);
        if (!result.ok) log(s, { kind: "trial", actor: a.id, target: p.inst.accusedId, text: result.error });
        maybeEndTurn(s, a);
        return;
      }
      if (p.inst.hornChoice) {
        const t = s.actors[p.inst.target]; if (a && t && !t.defeated) H.States.paradoxPayHorn(s, a, t, p.inst, p.horn);
        maybeEndTurn(s, a);
        return;
      }
      if (p.inst.grab) {   // Kenjutsu K2: answered, and now the hold lands or misses
        const t = s.actors[p.inst.target]; if (t) H.landGrab(s, a, t);
        if (t) H.speedSync?.(s, t);   // Kenjutsu K5: the respond path skips the engine's post-action speedSync, so a hold landed here would never start Friction
        H.checkOutcome?.(s);
        maybeEndTurn(s, a);
        return;
      }
      if (p.inst.limb) {   // the Titan-Slayer Mech's limb shot, answered (engine/titan-slayer.js)
        H.TitanSlayer.landLimb(s, a, p.inst); H.checkOutcome?.(s); maybeEndTurn(s, a);
        return;
      }
      if (p.inst.submissionFinish) {   // nobody broke it: the finish lands
        const t = s.actors[p.inst.target]; if (!p.broke && t && !t.defeated) H.submitFoe(s, a, t, `${t.name} did not break the finish.`);
        H.checkOutcome?.(s);
        if (p.resumeTurnStart && !s.outcome) { continueTurnStart(s); return; }   // MCR-01: this window paused turn start; resume it instead of ending the turn
        maybeEndTurn(s, a);
        return;
      }
      if (!p.resume && !p.inst.summonUltimateOrder && !p.inst.cardRip && sealsExit(s, a, p.inst)) {   // it lands on nothing, and the turn goes on
        log(s, { kind: "effect", actor: a.id, fizzled: true, text: `${p.inst.name} fizzles: it would have closed the Tourist's only way out.`, why: ["The Tourist always keeps a way off the map."] });
        H.finishDreamUltimate(s, a, p.inst);
        if (p.resumeTurnStart && !s.outcome) continueTurnStart(s); else maybeEndTurn(s, a);
        return;
      }
      log(s, { kind: "resolve", actor: a.id, text: `${p.inst.name} resolves on its committed tiles.` });
      if (p.inst.deception) for (const observer of Object.keys(s.knowledge)) if (s.knowledge[observer][a.id]) s.knowledge[observer][a.id].abilities[p.inst.ability] = true;
      if (p.resume) {   // a delayed effect at someone's turn start: finish it, then the rest of that turn start
        const mark = s.log.length;
        resolveDelayed(s, p.attacker, p.inst);
        finishRescue(s, p, a, mark);
        if (!s.outcome) continueTurnStart(s);
        return;
      }
      if (p.inst.summonUltimateOrder) {
        log(s, { kind: "summonOrder", actor: p.inst.owner, target: p.inst.summonId, text: `The response window closes. The summon ultimate remains committed and will fire on its summon's next turn.` });
        if (p.resumeTurnStart && !s.outcome) { continueTurnStart(s); return; }   // MCR-01: this window paused turn start; resume it instead of ending the turn
        maybeEndTurn(s, a);
        return;
      }
      if (p.inst.cardRip) { H.cardsFinishRip(s, a, p.inst); if (p.resumeTurnStart && !s.outcome) continueTurnStart(s); else maybeEndTurn(s, a); return; }   // Battle Cards C2 (R-20261103-26): a ripped damage card set lands here, once the Observer has had its reaction
      const mark = s.log.length;
      ClassRuntime?.referentFollow?.(s, a, p.inst, H);
      resolveAbility(s, a, p.inst);
      finishRescue(s, p, a, mark);
      ClassRuntime?.turnStep?.(s, a, p.inst, H);
      H.finishDreamUltimate(s, a, p.inst);
      // Did each answer work? Both sides learn from it (ai.js lessons): the attacker that this target answers this kind of
      // shot, the defender that this answer fails against this technique.
      for (const ans of p.answers || []) {
        const d = s.actors[ans.defender]; if (!d) continue;
        const after = s.log.slice(mark), taken = after.filter((e) => e.kind === "damage" && e.actor === a.id && e.target === d.id).reduce((n, e) => n + (e.amount || 0), 0);
        // Worked: the answer caught something (a rushed answer catches its share and the rest lands). Failed: disrupted or bypassed.
        const worked = taken === 0 || after.some((e) => (e.kind === "parry" && e.actor === d.id) || (e.kind === "negate" && e.barrierOwner === d.id)
          || (e.kind === "damage" && e.target === d.id && (e.why || []).some((w) => /rushed (Shield Wall|Membrane)/.test(w)))
          || (!!H.ab(ans.ability)?.wardLabel && e.kind === "damage" && e.target === d.id && e.warded > 0));   // a named self ward (Sun Ward, Treasure Hunter TH1b) that soaked part of the hit caught its share: not a failed answer
        log(s, { kind: "answered", attacker: a.id, target: d.id, actor: d.id, ability: ans.ability, attackAbility: p.inst.ability, delivery: p.inst.delivery, concept: p.inst.concept, stopped: taken === 0, worked, taken,
          text: taken === 0 ? `${d.name}'s ${H.ab(ans.ability).name} answered ${p.inst.name}: nothing got through.` : worked ? `${d.name}'s rushed ${H.ab(ans.ability).name} caught part of ${p.inst.name}: ${taken} LF got through.` : `${d.name}'s ${H.ab(ans.ability).name} did not stop ${p.inst.name}: ${taken} LF got through.` });
      }
      for (const ans of p.answers || []) {   // fooled once by this deceiver: the defender sees through its tricks for the rest of the battle
        const d = s.actors[ans.defender], last = [...s.log].reverse().find((e) => e.kind === "answered" && e.actor === ans.defender);
        const shown = d && shownDelivery(s, d, p.inst);
        if (!d || !last || last.worked || shown === p.inst.delivery) continue;
        ((s.seenThrough ||= {})[d.id] ||= {})[a.id] = s.round;
        log(s, { kind: "insight", actor: d.id, target: a.id, text: `${d.name} sees through ${a.name}'s trick: that ${p.inst.name} was never a ${shown} attack.`,
          why: ["Fooled once, the defender reads this deceiver's attacks as they really are for the rest of the battle."] });
      }
      if(p.inst.audienceOnly) for(const id of p.inst.audienceIds.filter(id=>!p.lookedAway.includes(id))){const audience=s.actors[id];if(audience&&!audience.defeated)addStun(s,a,audience,p.inst.audienceTempo||8);}
      if (p.resumeTurnStart && !s.outcome) continueTurnStart(s);   // MCR-01: this window paused turn start; the attack above is resolved, resume it
      else maybeEndTurn(s, a);
    }

    return { sealsExit, beginGradeSettle, freeGradeBurial, responseOptions, reactiveOptions, lineRescuers, openReactionWindow, openGrabWindow, openForkWindow, openResponseWindow, openCourtResponse, skipUnable, respond, closeResponseWindow, lfRefuse, lfPay };   // lfRefuse/lfPay: the class hook's borrowPerform (engine.js) pays an echo's LF price through these too (Ajin L1b)
  })();
});
