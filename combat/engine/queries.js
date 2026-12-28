"use strict";
// Queries for the UI and the AI.
// A part of the Concept Combat engine, split out of engine.js on 2026-10-11 (tools/split-engine.mjs). It is not a
// module in its own right: engine.js installs it with the host object H (everything the engine closure has in
// scope) and it hands back the functions it defines. Function bodies are exactly as they were in engine.js.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).queries = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { EnemySummons, C, ClassRuntime, DIRS, EM, EmergentIdeas, Parley, Vows, ab, abilitiesOf, actorAt, apply, barrierAt, classH, clone, currentId, dist, dreamSame, dreamSpaceRules,
      effectiveRange, heightAt, inside, isMonster, key, manifest, monsterCtx, moveBudgetFor, movementTempoCost, ownerOfConcept, paths, target, tileAt,
      unitAt, usableRamp, wildRules, grappled, summonRules, summonProfile } = H;
    // defined by parts installed after this one: reached through H when called
    const candidates = (...args) => H.candidates(...args);

    // ── queries for UI / AI ────────────────────────────────────────────────
    // Orgonite 2b (merged 1.3.563, moved out of engine.js summonProfile for the size cap): a worn charm's
    // summonPhiAdd raises the ΦF a summon costs.
    // Animated Body AB1a (R-20261122-44): the one Recover predicate (actions-turn.js handler, ai.js candidate) and the Snap Back repair.
    const AB = () => (typeof module === "object" && module.exports ? (() => { try { return require("../animated-body/animated-body.js"); } catch { return null; } })() : globalThis.ConceptCombatAnimatedBody) || null;
    const abDeps = () => ({ hasTrait: H.hasTrait, costMul: H.costMul, injury: H.Injury, downgrade: H.Injury?.downgrade });
    function canRecover(s, a) {
      const ab = AB(); if (ab) return ab.canRecover(s, a, abDeps());
      const baseAp = s.rules.actionCosts.utility + (H.hasTrait(a, "hypertrophicRegeneration") ? 10 : 0);
      const ap = Math.round(baseAp * H.costMul(s, a));   // the charged price: a slimed unit pays x1.5, a held one x2 (loop#1a26cb88035)
      if (a.tempo < ap) return `Recover needs ${ap} action points.`;
      if (a.lastRecoverTurn >= a.ownerTurns - s.rules.recover.cooldownTurns) return "Recover can't be used on consecutive turns.";
      const hyperReady = H.hasTrait(a, "hypertrophicRegeneration") && a.lf < a.maxLF;
      return a.pf >= a.maxPF && !hyperReady ? "ΦF is already full." : null;
    }
    const snapBack = (s, a) => AB()?.snapBack(s, a, abDeps()) || null;
    const animatedBodyRules = () => AB()?.RULES || null;
    const toonFloor = (s, a) => AB()?.bleedFloor(s, a, { hasTrait: H.hasTrait }) || 0;   // engine.js traps (size-capped core: one call)
    const snapBackReady = (s, a) => !!AB()?.snapBackReady(s, a, abDeps());
    const bodyStyle = (a) => AB()?.bodyStyle?.(a, H.hasTrait) || null;
    function summonPhiAdd(actor, cost) {
      const extraPhi = actor?.passives?.summonPhiAdd || 0;
      return extraPhi ? { ...cost, phiCost: (cost.phiCost || 0) + extraPhi } : cost;
    }
    function summonDreamMax(field, actor, maxActive) {
      const m = field && (actor?.widenedPalace || (actor && H.hasTrait(actor, "masterSummoner"))) ? Math.min(2, maxActive + 1) : maxActive;
      return actor?.summonSlots > m ? actor.summonSlots : m;   // C2t (R-20261206-14): a teaching battle's extra slots (Three Petals), set by the scenario for its battle only; kept here, not in engine.js (room pin T-ER1-2)
    }
    // The Actor's costumes alternate: a live actor-m means the next spawn is actor-f and vice versa;
    // the first of the battle is a seeded coin flip (mirror rule in director.js deliverCameo).
    function actorLook(s, a, ch, seed) {
      if (a.id === "player" && a.character === "warden" && (ch.level || 1) >= (C.progression.neonWardenLevel || 200)) return "neo-warden-purple-neon";   // Mala 2026-10-23: the level-200 look. Explicit sprites and learned forms still win (engine.js order).
      if (a.character !== "actor" || !ch.variants?.length) return null;
      const live = Object.values(s.actors || {}).find((u) => u && !u.defeated && ch.variants.includes(u.sprite))?.sprite;
      if (live) return ch.variants.find((v) => v !== live) || null;
      let h = 2166136261;
      for (const char of `${seed ?? 0}:${a.id}:look`) h = Math.imul(h ^ char.charCodeAt(0), 16777619) >>> 0;
      h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13;
      return ch.variants[(h >>> 0) % ch.variants.length];
    }
    // Innovation (muse, 2026-10-16): Prototype copies one witnessed damaging basic at the copying
    // tax; Recombine fuses 2+ readied damaging basics into one action; What If lets a basic resolve
    // as another known basic (options.whatIfAs) while the window holds. Called from manifest.
    // Corolla (C2, claude-math-combat-spec, family 379 sunflowers): the standing units of one side form a Corolla when there are
    // three or more, every pair shares the same non-empty set of concepts (the core), and each member is within 4 tiles of
    // another member. Computed on each read from positions and loadouts; nothing is stored. Returns null when no Corolla stands.
    function corollaOf(s, a) {
      if (!a || a.defeated || !(a.lf > 0)) return null;
      const members = Object.values(s.actors || {}).filter((u) => u && u.side === a.side && !u.defeated && u.lf > 0);
      if (members.length < 3 || !members.includes(a)) return null;
      const concepts = (u) => [u.primary, u.secondary].filter(Boolean);
      let core = null;
      for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
        const other = concepts(members[j]);
        const shared = concepts(members[i]).filter((c) => other.includes(c)).sort();
        if (!shared.length) return null;
        if (core === null) core = shared;
        else if (core.join("|") !== shared.join("|")) return null;
      }
      for (const u of members) if (!members.some((v) => v !== u && dist(s, u.x, u.y, v.x, v.y) <= 4)) return null;
      return { core, members };
    }
    // Corolla log (C2t, R-20261206-07; MATH_COMBAT.md C2 "Seen by the player"): the battle log names a formation once when it forms
    // and once when it breaks. The only thing stored is the core last seen per side (s.corollaSeen); the bonus itself is still read
    // fresh by corollaOf on every manifest. Called after every action (actions.js).
    function corollaWatch(s) {
      const seen = (s.corollaSeen ||= {});
      const live = Object.values(s.actors || {}).filter((u) => u && !u.defeated && u.lf > 0);
      const name = (c) => (H.conceptName ? H.conceptName(c) : c);
      for (const side of [...new Set(live.map((u) => u.side))]) {
        const members = live.filter((u) => u.side === side);
        let cor = null;
        for (const u of members) { cor = corollaOf(s, u); if (cor) break; }
        const key = cor ? cor.core.join("|") : null;
        const prev = seen[side] ?? null;
        if (key === prev) continue;
        seen[side] = key;
        if (prev) H.log(s, { kind: "formation", actor: members[0].id, text: `The Corolla on ${prev.split("|").map(name).join(" + ")} breaks.` });
        if (cor) H.log(s, { kind: "formation", actor: cor.members[0].id, tiles: cor.members.map((u) => [u.x, u.y]), text: `A Corolla forms on ${cor.core.map(name).join(" + ")}: ${cor.members.map((u) => u.name).join(", ")}.` });
      }
    }
    function innovationManifest(s, a, m, options, lens) {
      const abilityId = m.ability, d = ab(abilityId);
      // Preview and commitment use the same source. A response may close the selected ledger.
      if (abilityId === "directedGiving") {
        m.given = options.amount;
        if (options.funding != null) m.funding = options.funding;
        if (m.funding === "capital") m.ledgerId = options.ledgerId ?? a.activeLedgerId;
      }
      if (a.riteAugment?.checked?.[abilityId] && a.riteAugment.charges > 0) {   // Rites (Muse-2; moved here from engine.js manifest for the line cap): read-only here; charges spend at commit (resolveAbility), so previews are safe
        const g = a.riteAugment;
        if (g.potencyAdd) m.potency += g.potencyAdd;
        // Receipt honesty (Mala, 2026-10-24): +range prints only when the bump lands somewhere the cast
        // uses — the Far Shot liveRangeChange rule, reused. A bumped-but-unused range stat, a zero range
        // that cannot bump, a self cast, and a field wide of single all stay off the receipt.
        let liveRangeChange = false;
        if (g.rangeAdd) { if (m.delivery === "routed") { const before = m.routeBudget; m.routeBudget = Math.max(1, m.routeBudget + g.rangeAdd); liveRangeChange = m.routeBudget !== before; }
          else if (m.range > 0) { const before = m.range; m.range = Math.max(1, m.range + g.rangeAdd); liveRangeChange = m.range !== before && m.target !== "self" && !(m.delivery === "field" && m.area?.shape !== "single"); } }
        if (g.piercing) m.piercing = true;
        m.notes.push(`Rite-ink: ${g.charges} charge${g.charges === 1 ? "" : "s"}${g.potencyAdd ? `, +${g.potencyAdd} potency` : ""}${liveRangeChange ? `, +${g.rangeAdd} range` : ""}${g.piercing ? ", piercing" : ""}.`);
      }
      const vb = Vows?.techBoon?.(s, a);   // Technique stances: sworn oaths read on every cast, same shape as rite-ink
      if (vb) {
        let liveRangeChange = false;
        if (vb.potencyAdd) m.potency += vb.potencyAdd;
        if (vb.rangeAdd) { if (m.delivery === "routed") { const before = m.routeBudget; m.routeBudget = Math.max(1, m.routeBudget + vb.rangeAdd); liveRangeChange = m.routeBudget !== before; }
          else if (m.range > 0) { const before = m.range; m.range = Math.max(1, m.range + vb.rangeAdd); liveRangeChange = m.range !== before && m.target !== "self" && !(m.delivery === "field" && m.area?.shape !== "single"); } }
        if (vb.piercing) m.piercing = true;
        const receipt = `${vb.potencyAdd ? ` +${vb.potencyAdd} potency` : ""}${liveRangeChange ? ` +${vb.rangeAdd} range` : ""}${vb.shoveAdd ? ` +${vb.shoveAdd} shove tile` : ""}${vb.piercing ? " piercing" : ""}${m.effect === "gradeFill" && Vows?.live(s, a).some(v => v.on === "technique" && v.boon === "dustToSoil") ? " soil from airborne dust when stock is empty" : ""}`;
        m.notes.push(`Oath-bound (${vb.names.join(" + ")}):${receipt || " no applicable change"}.`);
      }
      // Corolla bonus: a member's technique of a core concept gains +2 potency (+3 with four or more members). It prints on the receipt.
      const cor = corollaOf(s, a);
      if (cor && (m.potency || 0) > 0 && cor.core.includes((d?.concepts || [])[0] ?? m.concept)) {
        const add = cor.members.length >= 4 ? 3 : 2;
        m.potency += add;
        m.notes.push(`Corolla (core ${cor.core.join(" + ")}, ${cor.members.length} petals): +${add} potency.`);
      }
      if (!m.restrained && (Vows?.restraintMul?.(s, a) ?? 1) !== 1 && (m.potency || 0) > 0 && m.effect === "damage") {
        const before = m.potency; m.potency = Vows.restrainPotency(before); m.restrained = true;
        m.notes.push(`Restrained Force: harmful potency ×0.4 (${before} → ${m.potency}).`);
      }
      // The Aviator (Mala, 2026-10-18): Aerodynamic and Thrust each add 2 to Propulsion's dash, and they stack (5 → 9).
      if (abilityId === "propulsion") {
        const add = ((a.traits || []).some((t) => (t?.id || t) === "aerodynamic") ? 2 : 0) + (H.ClassRuntime?.aeroForce?.(a) === "thrust" ? 2 : 0);
        if (add) { m.range = (m.range || 5) + add; m.chargeTiles = (d.chargeTiles || 5) + add; m.area = { ...(m.area || {}), length: m.range }; m.notes.push(`Aerodynamic and Thrust stretch the dash: ${m.range} tiles.`); }
      }
      // Sampler (the Mangaka's trait, Mala 2026-10-18): the first two Clips each turn are free; after two, one Juxtapose that turn
      // is free and charges nothing. Cut Out (the vow form) is never free. Counted in resolve.js (a.sampler).
      if ((a.traits || []).some((t) => (t?.id || t) === "sampler")) {
        const T = a.sampler?.turn === a.ownerTurns ? a.sampler : { clips: 0, juxt: false };
        if (abilityId === "clip" && T.clips < 2) { m.cost = 0; m.tempoCost = 0; m.samplerFree = true; m.notes.push(`Sampler: a free Clip (${T.clips + 1} of 2 this turn).`); }
        if (abilityId === "juxtapose" && T.clips >= 2 && !T.juxt) { m.cost = 0; m.tempoCost = 0; m.samplerNoCharge = true; m.notes.push("Sampler: two Clips this turn, so this Juxtapose is free (and charges nothing)."); }
      }
      const innoCopyable = (id) => { const dd = ab(id); return dd && dd.tier === "basic" && (!dd.timing || dd.timing === "immediate") && !dd.announce && dd.effect === "damage" && dd.target === "enemy" && dd.area?.shape === "single" && Number.isFinite(dd.potency); };   // the cyph-bars filter: a copy needs a plain damaging shape for the tax to bite
      if (m.effect === "prototype") {
        const tax = lens.copyTax || C.concepts.innovation.copy.tax, src = options.prototypeSource, seen = s.observedAbilities?.[a.id] || [];
        if (src && seen.includes(src) && innoCopyable(src)) {
          const sm = manifest(s, a, src, { copySource: true });
          m.prototypeOf = src; m.delivery = sm.delivery; m.target = sm.target; m.area = clone(sm.area);
          m.effect = "damage"; m.damageType = sm.damageType; m.potency = Math.max(1, Math.round(sm.potency * tax));
          m.range = sm.range; m.routeBudget = sm.routeBudget || 0;
          m.notes.push(`Prototype copies ${sm.name} at ×${tax}: ${m.potency} potency, the original's shape and counters kept.`);
        } else m.prototypeInvalid = true;
      }
      if (m.effect === "recombine") {
        const tax = lens.copyTax || C.concepts.innovation.copy.tax, need = lens.fuseNeed || 2, parts = options.recombineParts || [], known = [...abilitiesOf(a), ...(s.observedAbilities?.[a.id] || [])];   // own or witnessed basics (Lantern, 2026-10-18: the Mangaka holds no damaging basic of her own)
        const pms = parts.map((id) => (known.includes(id) && innoCopyable(id) ? manifest(s, a, id, { copySource: true }) : null));
        if (parts.length >= need && parts.length <= 3 && new Set(parts).size === parts.length && pms.every(Boolean) && pms.every((p) => p.delivery === pms[0].delivery)) {
          m.recombineParts = parts.slice(); m.recombineTax = tax; m.delivery = pms[0].delivery; m.target = pms[0].target; m.area = clone(pms[0].area);
          m.range = pms[0].range; m.routeBudget = pms[0].routeBudget || 0;
          m.recombineHits = pms.map((p) => ({ name: p.name, potency: Math.max(1, Math.round(p.potency * tax)), damageType: p.damageType }));
          m.potency = m.recombineHits.reduce((n, h) => n + h.potency, 0);   // display sum; resolve hits per part, each with its own channel
          m.notes.push(`Recombine fuses ${pms.map((p) => p.name).join(" + ")}: each at ×${tax}, one action.`);
        } else m.recombineInvalid = true;
      }
      if (options.whatIfAs && d.tier === "basic" && options.whatIfAs !== abilityId && a.status?.whatIf?.untilRound >= s.round) {
        const td = ab(options.whatIfAs);
        if (td && td.tier === "basic" && abilitiesOf(a).includes(options.whatIfAs)) {
          const tm = manifest(s, a, options.whatIfAs, { copySource: true });
          m.whatIfVia = abilityId; m.delivery = tm.delivery; m.target = tm.target; m.area = clone(tm.area);
          m.effect = tm.effect; m.damageType = tm.damageType; m.potency = tm.potency; m.range = tm.range;
          m.routeBudget = tm.routeBudget || 0; m.cost = tm.cost; m.announce = tm.announce || m.announce;   // the energy follows the effect produced, not the slot spent
          m.notes.push(`What If: ${d.name} played as ${tm.name}.`);
        }
      }
    }
    function decider(s) {
      if (s.outcome) return null;
      if (s.answerOffer) return { actor: s.answerOffer.user, kind: "answer" };   // Tandem T5b: the Answer holds the battle until its user chooses (summons/tandem-answer.js)
      if (s.trial?.awaitingJudgment) return { actor: s.trial.accusedId, kind: "judgment" };   // M2b (1.3): an unanswered guilty verdict holds the field until the accused chooses
      if (s.phase === "response") return { actor: s.pending.defenders[s.pending.responded.length], kind: "response" };
      if (s.phase === "bout") return { actor: s.sumoBout.player, kind: "bout" };   // TR1: only the player is asked; the rival's pick is worked out when both are shown
      if (s.phase === "mind" && s.mindDuel) {   // Mind duel: the concession waits on its loser; picks wait on the player first, then whoever is left
        const du = s.mindDuel;
        if (du.concede) return { actor: du.concede.by, kind: "mind" };
        if ([du.a, du.b].includes("player") && !du.picks.player) return { actor: "player", kind: "mind" };
        return { actor: [du.a, du.b].find((id) => !du.picks[id]) || du.a, kind: "mind" };
      }
      if (s.film?.kind === "banquet" && s.film.phase === "choice") {   // the Chef's table: a guest's open choice holds the room (banquet/banquet.js)
        const B = typeof module === "object" && module.exports ? require("../banquet/banquet.js") : globalThis.ConceptCombatBanquet;
        const g = B?.chooser(s); if (g) return { actor: g, kind: "banquet" };
      }
      if (s.film?.kind === "cardDuel" && s.film.phase === "choice") {   // Card Game CG1: challenged answers before duel turns start
        const CG = typeof module === "object" && module.exports ? require("../cardgame/cardgame.js") : globalThis.ConceptCombatCardGame;
        const g = CG?.chooser(s); if (g) return { actor: g, kind: "cardDuel" };
      }
      return { actor: currentId(s), kind: "turn" };
    }
    function moveOptions(s, id) {
      if (s.actors[id]?.status?.buried || s.actors[id]?.status?.warpRun) return [];   // buried; or committed to an Alcubierre Run (WM3)
      if (ClassRuntime && ClassRuntime.beforeMove(s, s.actors[id], classH())) return [];   // ClassRuntime: a vowed unit has no moves
      if (Vows && Vows.refuses(s, s.actors[id], "move") && s.actors[id]?.side !== "player") return [];   // Vows: AI Rooted stays dark; player tiles light so confirmVow can fire
      if (H.States?.refusesKind(s, s.actors[id], "move")) return [];   // States: a gate holds movement
      const a = s.actors[id];
      if (grappled(s, a) || a.status?.wrapped?.forTurn === a.ownerTurns) return [];   // Grapple: held; Binding Wraps: wrapped
      if (H.digLocked(s, a) || H.Cryptobiosphere?.netted(a)) return [];   // Q2 Dig in Backpack: the rest of this owner turn's movement is given up; CB2: a netted unit cannot walk
      const budget = H.Injury.moveBudget(s, a, moveBudgetFor(s, a)), P = H.movePaths(s, a, budget); const out = [];   // Injury: wounded legs −1 (min 0), maimed legs 0
      for (const [k, n] of P.dist) if (n > 0) { const [x, y] = k.split(",").map(Number), path = P.pathTo(x,y), tempoCost = movementTempoCost(s,a,path); if (tempoCost <= a.tempo && !H.wetEnd(s, a, x, y)) out.push({ to: [x, y], path, cost: n, tempoCost }); }
      if (isMonster(a)) { const ctx = monsterCtx(s); return out.filter(o => EM.canEndAt(a, o.to, ctx).ok); }   // shade to shade, inside its haunt, never beside fire
      if (H.summonRules?.Tandem?.of(a)) return out.filter((o) => H.summonRules.Tandem.moveAllowed(s, a, o.to, dist));   // Tandem T1: within its leash, or back toward its user
      return out;
    }
    function jumpOptions(s, id) {
      const a = s.actors[id]; if (a.tempo < H.jumpCost(s, a) || grappled(s, a) || H.relocationHold(s, a) || H.States?.refusesKind(s, a, "move") || (H.Injury?.gradeOf(a, "legs") || 0) === 2) return [];
      const kraken = a.kind === "kraken" || a.beast?.kind === "kraken";
      return DIRS.map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) => inside(s, x, y) && dreamSame(s,a.x,a.y,x,y)
        && heightAt(s, a.x, a.y) - heightAt(s, x, y) >= 2 && !tileAt(s, x, y).blocksMove && (!barrierAt(s, x, y) || barrierAt(s, x, y).passable) && !unitAt(s, x, y) && (!H.sized(a) || H.footOpen(s, a, x, y, "move")) && (!kraken || H.bodyWet(s, a, x, y)))   // TS-01: offer only landings the whole body fits; krakens only wet ones
        .filter((to) => !H.summonRules?.Tandem?.of(a) || H.summonRules.Tandem.moveAllowed(s, a, to, dist))   // Tandem T1: the leash
        .map((to) => ({ to, drop: heightAt(s, a.x, a.y) - heightAt(s, to[0], to[1]), damage: (heightAt(s, a.x, a.y) - heightAt(s, to[0], to[1]) - 1) * s.rules.fallDamagePerLevel / 2 }));
    }
    function climbOptions(s, id) {
      const a = s.actors[id]; if (grappled(s, a) || H.relocationHold(s, a) || a.tempo < H.climbCost(s, a) || H.States?.refusesKind(s, a, "move") || (H.Injury?.gradeOf(a, "legs") || 0) === 2) return [];
      const kraken = a.kind === "kraken" || a.beast?.kind === "kraken";
      return DIRS.map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) => inside(s, x, y) && dreamSame(s,a.x,a.y,x,y)
        && heightAt(s, x, y) - heightAt(s, a.x, a.y) >= 2 && !usableRamp(s, a.x, a.y, x, y)
        && !tileAt(s, x, y).blocksMove && (!barrierAt(s, x, y) || barrierAt(s, x, y).passable) && !unitAt(s, x, y) && (!H.sized(a) || H.footOpen(s, a, x, y, "move")) && (!kraken || H.bodyWet(s, a, x, y)))
        .filter((to) => !H.summonRules?.Tandem?.of(a) || H.summonRules.Tandem.moveAllowed(s, a, to, dist))   // Tandem T1: the leash
        .map((to) => ({ to, rise: heightAt(s, to[0], to[1]) - heightAt(s, a.x, a.y) }));
    }
    // The target check, gift controls and payment all need the fee after class discounts.
    // The manifest passed here is fresh. A quote cannot grant Chosen Fast or spend a discount.
    function applyCastDiscounts(s, a, id, m, commit = false) {
      const off = ClassRuntime?.austerity?.discount(s, a, id) || 0;
      if (off && m.cost > 1) {
        m.cost = Math.max(1, m.cost - off);
        if (commit) ClassRuntime.austerity.onRation?.(s, a, H);
      }
      if (id === "checkDam" && a.character === "bear_anchor" && a.quickDamTurn !== a.ownerTurns) {
        m.cost = 0;
        m.quickDam = true;
        m.notes.push("Quick Dam waives the first Check Dam's ΦF this turn. AP still applies.");
      }
      if (m.cost > 0 && ClassRuntime?.fox?.quickOrders(a, id)) { m.cost = 0; m.quickOrders = true; }
      const ma = ClassRuntime?.ma?.discount(a) || 0;
      if (ma && m.cost > 0) { m.cost = Math.max(0, m.cost - ma); m.maDiscounted = true; }
      return m;
    }
    function quotedManifest(s, a, id, options) {
      const m = manifest(s, a, id, options);
      return id === "directedGiving" || (id === "checkDam" && a.character === "bear_anchor") ? applyCastDiscounts(s, a, id, m) : m;
    }
    // For the UI: every tile's legality for an ability, plus area/route for legal tiles.
    function targeting(s, id, abilityId, options = {}) {
      const a = s.actors[id]; const m = quotedManifest(s, a, abilityId, options);
      const ledger = ["liquidation", "criticalMass", "theGivingPledge"].includes(abilityId) ? s.actors[a.activeLedgerId] : null;
      const origin = ledger && !ledger.defeated ? { ...a, x: ledger.x, y: ledger.y } : a;
      const range = []; const legal = [];
      if (m.target === "self" && m.effect !== "barrier") {
        const t = target(s, a, m, a.x, a.y, options); return t.ok ? { m, selfCast: true, range: t.tiles, legal: [{ at: [a.x, a.y], tiles: t.tiles }] } : { m, selfCast: true, range: [], legal: [], error: t.error };
      }
      const relayFirst = m.potency > 0 ? ClassRuntime?.relayOrigins?.(s, a) || [] : [];
      for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) {
        const reach = effectiveRange(s, origin, m, x, y);
        const [ox, oy] = m.area?.body ? H.nearTile(origin, x, y) : [origin.x, origin.y];
        if (dist(s, ox, oy, x, y) <= reach && !(x === ox && y === oy && m.range !== 0)) range.push([x, y]);
        const at = actorAt(s, x, y);
        if (Parley && at && (Parley.blocks(s, a, at) || Parley.reluctant?.(s, a, at))) continue;   // Parley: terms, talked down, distracted; Chef W4 AI reluctance (player units never filtered)
        const t = target(s, origin, m, x, y, options); if (t.ok) legal.push({ at: [x, y], tiles: t.tiles, route: t.route || null, section: t.section || null, borrowSource: t.borrowSource || null, dustFill: !!t.dustFill });
      }
      // Distributed Intelligence: a damaging technique can also be aimed from any of his towers (class-runtime relayFor).
      const origins = m.potency > 0 ? ClassRuntime?.relayOrigins?.(s, a) || [] : [];
      if (origins.length) { const home = [a.x, a.y], seen = new Set(legal.map((l) => l.at.join(",")));
        try { for (const [ox, oy] of origins) { a.x = ox; a.y = oy;
          for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) { if (seen.has(`${x},${y}`)) continue; const at = actorAt(s, x, y); if (Parley && at && (Parley.blocks(s, a, at) || Parley.reluctant?.(s, a, at))) continue; const t = target(s, a, m, x, y, options);
            if (t.ok) { seen.add(`${x},${y}`); legal.push({ at: [x, y], tiles: t.tiles, route: t.route || null, section: t.section || null, relay: [ox, oy] }); } } } }
        finally { a.x = home[0]; a.y = home[1]; } }
      const only=ab(abilityId)?.contract?.cast?.onlyType;
      if(only&&only!=="none")for(let i=legal.length-1;i>=0;i--){const [x,y]=legal[i].at,t=actorAt(s,x,y)||s.wild?.find(t=>H.coversTile(t, x, y));if(!t||!H.Contracts.matches(s,t,only))legal.splice(i,1);}
      return { m, range, legal };
    }
    // Dry-run an action on a copy: who loses what, and the explanation lines.
    function preview(s, action) {
      const r = apply(s, action, { preview: true });
      if (!r.ok) return { ok: false, error: r.error };
      let st = r.state;
      const announced = st.phase === "response";
      if (announced) { // assume no responses, to show the committed outcome
        let guard = 0;
        while (st.phase === "response" && guard++ < 6) st = apply(st, { type: "respond", actor: decider(st).actor, response: "none" }, { preview: true }).state;
      }
      // A unit the action itself brought onto the field (a Mummy rising as its Pharaoh falls) has no "before" to compare.
      const deltas = Object.values(st.actors).filter((t) => s.actors[t.id]).map((t) => ({ id: t.id, name: t.name, lf: s.actors[t.id].lf - t.lf, pf: s.actors[t.id].pf - t.pf })).filter((d) => d.lf || d.pf);
      // Wild monsters live apart from the actors; their losses are reported separately so callers opt in (engine/ai.js:
      // a communed plant striking back at a wild monster that hit it).
      const wildDeltas = (st.wild || []).map((m) => { const b = (s.wild || []).find((x) => x.id === m.id); return b ? { id: m.id, name: m.name || m.kind, lf: (b.lf || 0) - (m.lf || 0) } : null; }).filter((d) => d && d.lf);
      return { ok: true, deltas, wildDeltas, events: st.log.slice(s.log.length), announced, pending: r.state.pending, state: st };   // D1: standingValue diffs statuses (read-only; each preview owns its clone)
    }
    // Inspired ultimates (docs/inspired-ultimates.md): with a full bar and too little ΦF, one Inspiration pays the whole ΦF.
    function inspiredPay(s, a, m) {
      const n = s.rules.inspiration?.ultimatePoint; if (!n) return false;   // 0/false switches the rule off (sims)
      return m?.tier === "ultimate" && (a.pf || 0) < m.cost && (a.inspiration || 0) >= n && (a.ultimateCharge || 0) >= s.rules.ultimateChargeMax;
    }
    // Free first use (HOTBUILDS.md 1b; W0b): the first use in the span costs 0 action points and 0 ΦF.
    // Returns the span when this use is free, falsy otherwise. Ultimates never ride, whatever the def says.
    // The flag reads off the def (engine.js is at its char cap, so no manifest carry).
    function freeFirstFree(a, m) {
      if (!a || !m || m.tier === "ultimate") return false;
      if (a.substrate && ["prototype", "recombine"].includes(m.ability)) return "substrate";   // Florence (F2): the substrate stamp makes her next Innovation copy free
      const def = ab(m.ability), flag = def?.freeFirst;
      // freeFirstFor: a shared def (focus is Bastet's too) names the characters the free use belongs to (HOTBUILDS.md section 2: the Hypnotist's). Merge fix, 1.3.546.
      if (Array.isArray(def?.freeFirstTraits) && !def.freeFirstTraits.some(t=>(a.traits||[]).some(x=>(typeof x==="string"?x:x.id)===t))) return false;
      if (Array.isArray(def?.freeFirstFor) && !def.freeFirstFor.includes(a.character)) return false;
      if (flag === "turn") return (a.freeTurns || {})[m.ability] === a.ownerTurns ? false : "turn";
      if (flag === "battle") return (a.freeBattle || {})[m.ability] ? false : "battle";
      return false;
    }
    // Why this unit may not cast this technique at all, whoever or whatever it is aimed at; else null. It reads and changes nothing. The action
    // asks it first (actions-technique.js), and a tenant's turn end asks it too (tenancy.js).
    function techniqueClosed(s, a, id) {
      if ((a.sealedTechs || []).includes(id)) return `${ab(id)?.name || id} is sealed by the court: cast nothing sealed.`
      if (a.status?.offTempo && id === a.status.offTempo.banned && (a.status.offTempo.expiresAt ?? 99) > (a.ownerTurns ?? 0)) return `${ab(id)?.name || id} is off-tempo: the last technique is forbidden for a round.`;   // hotbuilds W1b / Bishop F4: the primed answer's price (Fixed Gaze or Purple Litany)
      if (a.status?.crownEntranced && (a.status.crownEntranced.until == null || a.status.crownEntranced.until >= a.ownerTurns) && ((ab(id)?.potency || 0) > 0 || ab(id)?.effect === "damage")) return "Entranced: you cannot attack until the hold ends.";   // Crown of Plates: cannot attack; move, Guard and support stay open
      if (id === "crownOfPlates") { const live = (f) => { const t = f && s.actors?.[f.target]; return t && !t.defeated && (f.expiresAt ?? 99) > (a.ownerTurns ?? 0); }; if (!live(a.focus) && !live(a.focusSecond)) return "Crown of Plates needs a foe you have Fixed."; }   // preview-visible (repeats #8): beforeAbility is skipped when s.preview
      if (a.status?.sealed && ab(id)?.tier !== "basic") return `${ab(id)?.name || id} is sealed (${a.status.sealed.by || "debt"}): techniques and ults are closed; basics remain.`;   // W1.3: confiscation binds
      return null;
    }
    const personHeld = (a) => (a.controller ? a.controller === "player" : a.id === "player");
    function availableAbilities(s, id, opts = {}) {
      const a = s.actors[id];
      // Resonant Heirlooms JI1: instrument arts ride the separate passives.instrumentArtIds record
      // (soulArtIds are never overwritten). Granted here, beside the loadout list, so menus, the AI
      // and reactive answers see them; engine.js abilitiesOf stays at its size cap untouched.
      const ids = [...new Set([...abilitiesOf(a), ...((a.passives?.instrumentArtIds || []).filter((x) => ab(x)))])].filter((x) => !ab(x)?.readings || a.controller === "player" || a.id === "player")
        .filter((x) => !personHeld(a) || !C.concepts[ab(x)?.concepts?.[0]]?.aiOnly);   // Marine Chemist MC1: a concept no person can cast yet (Homology until its picker, L3) stays off a person's list; the computer keeps it
      // Prophecy S2 (spec T8): only the player's own units seal; every AI path reads this list   // includes anything learned by watching, for every class (tests/learned.test.mjs)
      return ids.map((abId) => {
        const m = quotedManifest(s, a, abId);
        const mastered = !!s.rules.mastery && (a.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === s.rules.mastery.trait);
        const ultimateReady = m.tier !== "ultimate" || (!dreamSpaceRules?.ultimatesBlocked(a, s.dreamSpace, s.rules) && (a.ultimateCharge >= s.rules.ultimateChargeMax || mastered));
        const contract=H.Contracts?.status(s,a,abId);
        const collateral = !!H.Tally && H.Tally.held(s, a) === abId;   // the ledger boss holds it (engine/tally.js)
        const held = H.ownFeetHold(s, a, abId), blocked = H.fruitBlocked?.(s, a, abId) || H.tenantBlocked?.(s, a, abId) || held, part = !blocked && H.C.rules.heldPart[abId] && H.bodyHold(s, a) ? `${H.bodyHold(s, a)} ${m.name}: ${H.C.rules.heldPart[abId].says}.` : null;   // Sinkerfruit: the sea takes it (engine/fruit.js)
        const ff = freeFirstFree(a, m), ffOn = !!ff;
        const funded = abId === "directedGiving" ? ClassRuntime.canFundGift(s, a, m.cost) : a.pf >= m.cost;
        return { id: abId, m, contract, source: ownerOfConcept(a, m.concept), ...(collateral ? { collateral: true } : {}), ...(blocked ? { blocked, ...(blocked === held ? { held: true } : {}) } : {}), ...(part ? { heldPart: part } : {}), ...(ff ? { freeFirst: ff } : {}), affordable: !blocked && (!contract||contract.ready) && !collateral && !a.quickenedSpent?.[abId] && !(m.lfPrice && a.lf <= m.lfPrice) && !((ab(abId)?.inspirationPrice || 0) > (a.inspiration || 0)) && (funded || inspiredPay(s, a, m) || ffOn) && (a.tempo >= m.tempoCost || ["damage", "field"].includes(m.effect) || ffOn) && ultimateReady, revealed: !!s.disclosures[id][abId] };
      }).filter((x) => opts.answers || !ab(x.id)?.answerOnly);   // answer-only techniques (Fixed Gaze) are not own-turn casts: the menu never offers them, the window asks with { answers: true } (triage 2026-11-04)
    }

    // The live Fixed foe (hotbuilds W1b): the Focus mark's target while it holds (cast or earned; the mark is
    // never cleared, so expiry is read, not swept — ledgers.js hit()). A dead mark is no mark. Fixed Gaze (primed)
    // and the Entrainer AI checks read this one helper.
    function fixedFoe(s, a) {
      const f = a?.focus, t = f && s.actors?.[f.target];
      if (!t || t.defeated) return null;
      if (!((f.expiresAt ?? 99) > (a.ownerTurns ?? 0))) return null;
      return t.id;
    }
    // Both marks (hotbuilds W1c): Second Gaze holds a second foe beside the first; either primes.
    function fixedFoes(s, a) {
      const live = (f) => { const t = f && s.actors?.[f.target]; return t && !t.defeated && (f.expiresAt ?? 99) > (a.ownerTurns ?? 0) ? t.id : null; };
      return [live(a?.focus), live(a?.focusSecond)].filter(Boolean);
    }

    // Belief is a rare, seed-stable opportunity: repeated AI evaluation during one turn
    // returns the same result and cannot reroll until the next round.
    function seededChance(label) {
      let h = 2166136261;
      for (const c of label) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    }
    function beliefSummonCandidate(s, a) {
      if (a.boss === "kaiju") return H.broodCandidate(s, a);   // the Insect Kaiju calls its brood, nothing else (true-forms.js)
      if (a.boss === "frogan") return H.featherRiftCandidate(s, a);   // boss Frogan: Featherfall Rift on a full bar (true-forms.js; IR4)
      { const toy = H.ChristmasToys?.candidate(s, a); if (toy) return toy; }   // CVD1t (engine/christmas-toys.js); a Toymaker who also believes still has that call
      if (EnemySummons?.qualifies(a, s)) return EnemySummons.candidate(s, a, { ...H, seededChance });
      const strength = a.beliefStrength || 1;
      if ((a.side !== "enemy" && !s.rules.evenSides) || !a.passives.rareMonsterSummon || a.beliefSummonUsed
        || a.tempo < 50 || a.pf < 6 || seededChance(`${s.seed}:${s.round}:${a.id}:belief`) >= (a.passives.uncontrolledDreamSummons ? 0.25 : 0.12)) return null;
      const dreamPool = strength >= 2 ? dreamSpaceRules?.enemyMonsterPool?.(strength) || {} : {};
      const dreamKeys = Object.keys(dreamPool).filter(key => !Object.values(s.actors).some(t=>!t.defeated&&t.dream?.key===key));
      const wildKeys = (wildRules?.data?.monsters ? ["feralPig", "termites"].filter(kind => wildRules.data.monsters[kind]
        && wildRules.data.monsters[kind].form === "unit" && !s.wild.some(m => m.kind === kind)) : []);
      const dreamOnly = strength >= 2 && dreamKeys.length > 0;
      const pool = dreamOnly ? dreamKeys : strength === 1 || !dreamKeys.length ? wildKeys : dreamKeys;
      if (!pool.length || (dreamOnly && !dreamSpaceRules?.makeEnemyDreamActor)
        || (!dreamOnly && (!wildRules?.summonMonster || s.wild.filter((m) => !(m.form === "field" && m.owner != null)).length >= (wildRules.data.rules.maxActive || 3)))) return null;
      const maxCount = strength >= 3 ? 2 : 1;
      const count = maxCount === 2 && seededChance(`${s.seed}:${s.round}:${a.id}:belief-count`) < 0.5 ? 2 : 1;
      const chosen = [];
      for (let i=0;i<count;i++) chosen.push(pool[Math.floor(seededChance(`${s.seed}:${s.round}:${a.id}:belief-kind:${i}`)*pool.length)]);
      if (a.tempo < 50 * count || a.pf < 6 * count) return null;
      const candidates = [];
      const radius = dreamOnly ? 4 : 1, minimum = dreamOnly ? 2 : 1;
      for(let y=0;y<s.arena.h;y++) for(let x=0;x<s.arena.w;x++) {
        const d=dist(s,a.x,a.y,x,y);
        if(d<minimum||d>radius||actorAt(s,x,y)||s.wild.some(m=>m.form==="unit"&&H.coversTile(m, x, y))
          ||tileAt(s,x,y).blocksMove||(barrierAt(s,x,y)&&!barrierAt(s,x,y).passable)) continue;
        candidates.push([x,y]);
      }
      if(candidates.length<count) return null;
      candidates.sort((p,q)=>seededChance(`${s.seed}:${s.round}:${a.id}:belief-tile:${p[0]},${p[1]}`)-seededChance(`${s.seed}:${s.round}:${a.id}:belief-tile:${q[0]},${q[1]}`));
      return dreamOnly
        ? { type:"monsterSummon", actor:a.id, dreamKinds:chosen, tiles:candidates.slice(0,count) }
        : { type:"monsterSummon", actor:a.id, kind:chosen[0], at:candidates[0] };
    }

    function foldAt(s, x, y) {   // Folding: the live paper crossing on a tile, if any
      return (s.barriers || []).find((b) => b.foldCrossing && b.x === x && b.y === y && s.actors[b.owner] && s.actors[b.owner].ownerTurns < b.expiresAt) || null;
    }
    // A rite checkbox is a hit the ink can ride. Reads the card: manifest copies no merge flag and defaults damageType.
    // Lives here, not on the content object: C must stay structured-cloneable (integrator glue, 2026-10-22).
    function riteDraws(def) {
      if (!def || def.delivery === "signal") return false;
      if (def.effect === "damage") return true;
      if (def.effect) return false;
      return !!(def.merge && def.potency > 0 && (def.damageType || def.channel));
    }
    // A new body built from the player's record (backup officer, Customer, Kaiba, Gaia's arrival) is fresh, not a copy:
    // the player's form rode along, and when that copy ended it restored the form's saved sprite, so officers turned
    // into the Warden (Mala, 2026-10-27: "this feels like the matrix"). The summon reset (summons.js freshen) clears the
    // rest of the player's running state when summons are loaded; callers then set the body's own fields.
    function freshBody(base, s) {
      const a = H.clone(s?.spawnBase && base?.id === "player" ? s.spawnBase : base);   // start from the battle-start player: nothing gained mid-battle carries over
      if (a.form?.own) { a.sprite = a.form.own.sprite; a.size = a.form.own.size; }   // a copy of someone in the Somatic Colossus is of the person
      if (H.summonRules?.freshen) H.summonRules.freshen(a);
      else { a.form = null; a.formCooldownUntil = 0; for (const k of ["priorSprite", "priorSide", "priorName", "aura", "vows", "focus", "contractActive", "formsEntered", "formVowSpent", "heartScroll", "learnedForms", "embodied"]) delete a[k]; }
      Object.assign(a, { summon: null, beads: [], ritual: null, dream: null, rite: null, rites: null, riteAugment: null, dance: null, inspiration: 0, audition: null, husk: false, pendingSwap: null, knockedOut: false, escaped: false, hunterQuarry: null });   // H2: a fresh body starts with no Quarry (lifecycle table); Fire Dance D1: dance never clones
      for (const k of ["perkMods", "widenedPalace", "soul", "maxSoul", "soulKind", "fruit", "beastSummons", "stateOffers", "orbitKit", "styleConcept"]) delete a[k];   // setup carries too: bought perks (R-20261224-04), the Sinkerfruit kit and carried creatures are the player's
      delete a.runes;   // Duck Goliath HG2: a copy starts with every stone dark
      delete a.aimedWound;   // a copy has not been hurt yet
      delete a.lentForm; delete a.grown;   // the Somatic Colossus is lent to one fighter, not to copies of them
      delete a.suspense;   // the Gladiatrix GL1: nobody has watched the copy do anything
      delete a.aiPlan;   // AI Sight I1: a clone or summon never inherits the plan (lifecycle: not copied)
      Object.assign(a, { beliefStrength: 0, level: 1, xp: 0, proficiency: 1, status: Object.fromEntries(Object.keys(a.status || {}).map((k) => [k, null])) });   // sites set their own after   // ensureSoul (damage.js) rebuilds the soul from the body's own character   // not in the summon reset; a spawned body starts without them
      if (H.Injury) a.injuries = H.Injury.fresh();   // clones arrive at all-zero
      if (a.passives && "bossRespect" in a.passives) { const p = { ...a.passives }; delete p.bossRespect; a.passives = p; }
      return a;
    }
    // Moved whole from engine.js for O2c (engine cap): +1 hint per observed palace room, per actor and summon.
    function summonQuestionHints(s, id, key) {
      const a = s.actors[id];
      return (a?.passives?.questionHint || 0) + (s.summonHintCount || 0) + (EmergentIdeas?.rehearsalHints(a) || 0) + (key ? s.summonHints?.[id]?.[key] || 0 : 0);
    }
    function dreamReadiness(s, id, key, unlocked = s.unlockedSummons || []) {
      const actor = s.actors[id];
      if (!actor || actor.defeated || actor.lf <= 0) return { ok: false, reason: "Choose a living summoner." };
      if (actor.form?.golden) return { ok: false, reason: "The Integrated Self has no need to summon." };
      if (!summonRules || !dreamSpaceRules?.makeEnemyDreamActor) return { ok: false, reason: "Summoning is unavailable." };
      if (!summonRules.callsPalace(actor) || actor.id !== "player") return { ok: false, reason: "Only you can call dreams." };   // K1 O2: the account's dreams are the player character's set
      const bare = typeof key === "string" && key.startsWith("enemyDream:") ? key.slice(11) : null;
      const def = bare ? dreamSpaceRules.enemyMonsterPool(99, [bare])[bare] : null;
      if (!def || def.broodOnly) return { ok: false, reason: "No such dream." };
      if (!summonRules.familiarSet(actor, unlocked).includes(key)) return { ok: false, reason: `${def.name} has not joined you: unlock it first.` };   // K1 O2: dreams are the player character's set only
      if ((s.dreamUsed || {})[`${id}:${bare}`]) return { ok: false, reason: `${def.name} has answered once this battle already.` };
      const profile = summonProfile(s, id);
      if (profile.active.length >= profile.maxActive) return { ok: false, reason: profile.maxActive === 1 ? "Another summon is already on the field." : `Your ${profile.maxActive} summon slots are already occupied.` };
      const cost = s.rules.enemySummons;
      if (actor.tempo < cost.apCost) return { ok: false, reason: `Calling needs ${cost.apCost} action points.` };
      if (actor.pf < cost.phiCost) return { ok: false, reason: `Calling needs ${cost.phiCost} ΦF.` };
      return { ok: true, duration: cost.turns };
    }
    // Action seams A3a (2026-11-12): the rows of every card in a drawer, in registration order.
    // extra carries what only the caller knows (the effort selector's invest, a focus kind). Dark by intent.
    function actionOptions(s, id, drawer, extra = {}) {
      const a = s.actors[id], out = [];
      if (!a) return out;
      for (const type of Object.keys(H.actionCards)) {
        const card = H.actionCards[type];
        if (card.drawer !== drawer) continue;
        for (const row of card.options(s, a, extra)) out.push(row);
      }
      return out;
    }
    function refugeLabTestOptions() {   // Growth Gap GG1: spec 17x10 room (open at (4,4), proof station (11,4), practice foe (15,4)); the foe stands down for rounds 1-2
      return { encounter: "firstWall", title: "Two Exits · Refuge lab", seed: 41, startingActor: "player", refugeLab: true, noEnemyDecks: true, arenaData: { name: "Two Exits", map: ["#################","#.......#########","#.......#########","#.......###.#####","#...............#","#.......#########","#.......#########","#.......#########","#################","#################"], objects: [] }, participants: [{ id: "player", character: "warden", side: "player", at: [4, 4] }, { id: "foe", character: "soldier", side: "enemy", at: [15, 4], standDownUntil: 2 }], loadouts: { player: { cards: { deck: ["refuge"] } } } };
    }
    function proficientSummonerTestOptions() {
      return { encounter: "firstWall", focusedDreamTest: true, proficientSummonerTest: true, title: "Proficient Summoner · emergent idea test", seed: 43, startingActor: "player", initialSummons: [],
        arenaData: { name: "Emergent Ideas test", map: Array(7).fill("..........."), objects: [] },
        participants: [{ id: "player", character: "warden", side: "player", at: [3,3] }, { id: "student", character: "student", side: "enemy", at: [9,3] }],
        loadouts: { player: { primary: "barrier", secondary: "imagination", reserve: ["elasticity"], traits: ["fullBeliever"] } } };
    }
    // Boss Frogan (claude-instant-regeneration-spec IR3; R-20261122-77, -78, -81), moved out of engine.js create() for the
    // core budget (T-ER1-2): regeneration is boss-only; post-build trait grants don't recompute combat mods, so set
    // passives.regenPerTurn directly as with the Emissary, and open the trait's insight card at spawn.
    function froganRegen(s) {
      const insightRules = H.insightRules;
      for (const u of Object.values(s.actors)) {
        if (u.boss !== "frogan") continue;
        if (!(u.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === "instantRegeneration")) u.traits.push("instantRegeneration");
        u.passives.regenPerTurn = s.rules.instantRegeneration?.lf ?? 20;
        const T = insightRules?.data?.traits?.instantRegeneration, dk = s.insight?.decks?.[u.id];
        if (T && dk?.cards && !dk.cards.some((c) => c.trait === "instantRegeneration")) {
          dk.cards.unshift({ id: `${u.character}:trait:instantRegeneration`, kind: "trait", trait: "instantRegeneration", text: `${T.name}: ${T.text}`, open: true, difficulty: 0, spiritual: false, unlocks: T.unlocks || [] });
          const kn = s.insight.knowledge?.[u.id]; if (kn?.revealed && !kn.revealed.includes(dk.cards[0].id)) kn.revealed.push(dk.cards[0].id);   // open card: known at spawn, like spawnKnowledge
        }
      }
    }
    const RivalAims = typeof module === "object" && module.exports ? require("../modes/rival-aims.js") : globalThis.ConceptCombatRivalAims;
    return { applyCastDiscounts, quotedManifest, corollaWatch, RivalAims, froganRegen, refugeLabTestOptions, canRecover, snapBack, snapBackReady, bodyStyle, animatedBodyRules, toonFloor, summonPhiAdd, summonDreamMax, decider, moveOptions, jumpOptions, climbOptions, targeting, preview, techniqueClosed, availableAbilities, actionOptions, seededChance, beliefSummonCandidate, actorLook, innovationManifest, foldAt, riteDraws, freshBody, inspiredPay, summonQuestionHints, freeFirstFree, fixedFoe, fixedFoes, dreamReadiness, proficientSummonerTestOptions };
  })();
});
