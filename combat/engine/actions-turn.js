"use strict";
// Actions, the turn family: end, stall, kneel, meditate, recoverWater, guard, stance, overwatch, cower, recover.
// Split out of actions.js on 2026-11-11 (tools/split-actions.mjs, action seams A2; the map is tools/action-families.json,
// the lookup docs/action-families.md). Not a module in its own right and not in engine.js's ENGINE_PARTS: actions.js
// installs it with the host object H and K, the names actions.js has in its own scope (K.handlers is the action table).
// It adds its handlers to that table, and refuses an action type that is already there. Function bodies are exactly as
// they were in actions.js. To add an action to this family: write its handler below and take any new name from H or K.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).actionsTurn = install;
})(typeof self !== "undefined" ? self : this, function install(H, K) {
  return (function () {
    const { Bonds, ClassRuntime, EM, MED, Vows, classH, endTurn, hasTrait, log, spendTempo } = H;
    const { handlers, hermitCharge, stallPreview } = K;
    const family = {
      digOut(s, a, act) {
        const buried = s.actors[act.target || a.id];
        if (!buried?.status?.buried || buried.defeated) return "Choose someone buried under earth.";
        if (a.status?.buried && buried.id !== a.id) return "Dig yourself out before helping another unit.";
        if (buried.id === a.id) { a.digOutAtEnd = true; a.tempo = 0; log(s, { kind: "digOut", actor: a.id, text: `${a.name} spends the turn digging free.` }); endTurn(s); return; }
        if (buried.side !== a.side || H.dist(s, a.x, a.y, buried.x, buried.y) > 1) return "Choose a buried ally beside you.";
        const error = spendTempo(s, a, 4, "Dig Out"); if (error) return error;
        H.freeGradeBurial(s, buried); log(s, { kind: "digOut", actor: a.id, target: buried.id, text: `${a.name} digs ${buried.name} free.` });
      },
      // Mala, 2026-10-11: ending a turn banks what is left, exactly as Stall does. Throwing the points away was never
      // the better choice, so it is no longer a choice.
      // `discard: true` ends without banking; nothing in play sends it (tests and scripted scenes that need a clean budget).
      end(s, a, act) {
        if (H.Instinct.lying(a)) return H.Instinct.restTurn(s, a);   // a lying unit ends its turn without banking
        if (a.tempo > 0 && !act?.discard) return handlers.stall(s, a);
        if (s.gradingChanged?.length) s.gradeClosingTempo = a.tempo;
        a.tempo = 0;
        log(s, { kind: "tempo", actor: a.id, text: `${a.name} ends the turn.` });
        endTurn(s);
      },
      stall(s, a) {
        if (H.Instinct.lying(a)) return H.Instinct.restTurn(s, a);   // no Cat Nap and no bank while lying
        if (a.tempo <= 0) return "There are no action points left to bank.";
        const nap=stallPreview(s,a.id),banked=nap.banked;
        if(nap.healed){a.lf+=nap.healed;log(s,{kind:"catNap",actor:a.id,amount:nap.healed,text:`${a.name} takes a Cat Nap: spends ${nap.spent} AP to restore ${nap.healed} LF (${a.lf}/${a.maxLF}); ${banked} AP remain to bank.`,why:["5 bankable AP per LF; at most 8 LF per nap. Spent AP cannot also be banked."]});}
        { const M = s.rules.mastery, heal = M && !a.routed && (a.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === M.trait) ? Math.min(M.stallHeal, a.maxLF - a.lf) : 0;   // Mastery: rest is recovery (not while routed/cowering, 1.3.577 termination fix)
          if (heal > 0) { a.lf += heal; log(s, { kind: "effect", actor: a.id, amount: heal, text: `${a.name} stalls with a master's ease: +${heal} LF (${a.lf}/${a.maxLF}).`, why: [`Mastery: Stall also restores ${M.stallHeal} Life Force.`] }); } }
        // True Super Speed SS4: beat 2 is not an owner turn, so beat 1's bank has not been spent yet: ending beat 2 with points left adds to it (to the bank cap) instead of replacing it.
        const prior = a.beatNo === 1 ? (a.bankedTempo || 0) : 0, total = Math.min(s.rules.maxBankedActionPoints ?? 100, prior + banked), lost = prior + banked - total;
        if (s.gradingChanged?.length) s.gradeClosingTempo = banked;
        a.bankedTempo = total; a._heldAtEnd = total; a.lastStallRound = s.round;   // W5.3: heat reads what the gambler held
        log(s, { kind: "stall", actor: a.id, text: `${a.name} stalls, banking ${banked} action points for a later turn${prior ? `, on top of the ${prior} the first beat banked` : ""}${nap.overflow + lost ? ` (the ${nap.overflow + lost} point overflow is lost)` : ""}.`, why: [`Bank cap: ${s.rules.maxBankedActionPoints} points; unused tempo is carried only by choosing Stall.`] });
        a.tempo = 0; endTurn(s);
      },
      kneel(s, a) {
        if (a.status?.kneeling) return `${a.name} is already kneeling.`;
        const wanted = a.id === "player" && (s.courtPrior?.law || 0) <= -1;   // M2b (3.6): the law wants more from the wanted — kneeling costs double (builder's pick)
        const spend = spendTempo(s, a, ((H.Dispatch?.RULES.kneelAp) ?? 10) + (wanted ? 10 : 0), "Kneel"); if (spend) return spend;
        H.Dispatch.kneel(s, H, a.id);
        if (wanted) log(s, { kind: "dispatch", actor: a.id, text: `${a.name} kneels, and the law names its premium: the wanted pay double to submit.` });
      },
      meditate(s, a) {   // C15: 40 AP for ultimate charge. Once per turn, any number of turns running, and no Guard in the same turn.
        if (a.ultimateCharge >= s.rules.ultimateChargeMax) return "Ultimate charge is already full.";
        if (a.lastMeditateTurn === a.ownerTurns) return "Already meditated this turn.";
        if (a.guardUsedThisTurn) return "You cannot Meditate in a turn you have Guarded.";
        const spendError = spendTempo(s, a, MED.ap, "Meditate"); if (spendError) return spendError;
        a.lastMeditateTurn = a.ownerTurns; a.meditateNoGuard = a.ownerTurns;
        const contemplative = hasTrait(a, "contemplative"), restless = hasTrait(a, "restless"), before = a.ultimateCharge;
        const PC = hasTrait(a, "perfectConcentration") ? s.rules.concentration?.perfect : null;   // Perfect Concentration meditates deeply
        a.ultimateCharge = Math.min(s.rules.ultimateChargeMax, before + (PC ? (contemplative ? PC.withContemplative : PC.meditateGain) : contemplative ? MED.contemplativeGain : restless ? MED.restlessGain : MED.gain));
        (s.meditateLog ||= []).push({ actor: a.id, round: s.round, gain: a.ultimateCharge - before, contemplative, restless });
        log(s, { kind: "charge", actor: a.id, meditate: true, text: `${a.name} meditates: +${a.ultimateCharge - before} ultimate charge (${a.ultimateCharge}/${s.rules.ultimateChargeMax}).`,
          why: ["No Guard in a turn spent meditating; every turn may hold one stillness.", ...(contemplative ? ["Contemplative: a deeper stillness (+35)."] : restless ? ["Restless: cannot settle (+15)."] : [])] });
        hermitCharge(s, a, "meditate");   // Sleep Plenty: bonus on top of the normal gain
        H.Kaipo?.rested(s, a);
      },
      recoverWater(s,a) {
        const option=H.waterRecovery(s,a);
        if(!option?.allowed)return "You must reach dry ground to stop drowning here.";
        const error=spendTempo(s,a,option.cost,option.label);if(error)return error;
        a.status.drowning=null;a.waterContact=H.key(a.x,a.y);a.waterSafeAt=a.waterContact;
        H.log(s,{kind:"drowning",actor:a.id,target:a.id,text:`${a.name}: ${option.label.toLowerCase()}; drowning stops.`,why:[`${option.cost} AP paid on their own turn.`]});
      },
      guard(s, a, act) {
        if (a.guardUsedThisTurn) return "Guard is already set for this turn.";
        if (a.meditateNoGuard === a.ownerTurns) return "You cannot Guard in a turn spent meditating.";
        if (Vows) { const no = Vows.gate(s, a, "guard", null, act, { log }); if (no) return no; }   // Vows: Open Guard; breakVow elects the breach
        const cost = H.guardAp(s, a), before = a.tempo, near = H.attached(s, a);
        const spendError = spendTempo(s, a, cost, "Guard"); if (spendError) return spendError;
        if (near) { a.attachmentUsed = true; log(s, { kind: "effect", actor: a.id, text: `${a.name} guards beside a badly hurt ally: ${s.rules.actionCosts.guard - cost} AP less.`, why: ["Protective Attachment: once a battle, beside an ally below 30 LF."] }); }
        const fraction = before / Math.max(1, a.tempoCapacity);
        const bare = Math.max(s.rules.guardReduction.min, Math.min(s.rules.guardReduction.max, s.rules.guardReduction.min + (s.rules.guardReduction.max - s.rules.guardReduction.min) * fraction));
        const reduction = H.Interact ? H.Interact.guardCut(s, a.id, bare) : bare;   // IX2: the weapon stand's shield
        const multiplier = 1 - reduction; a.guardUsedThisTurn = true;
        if (H.tenantRent?.(s, a)) return;   // Exile tenancy: the first Guard of the battle is her keep: paid, and no guard forms (engine/tenancy.js)
        a.status.guard = { label: "Guard", owner: a.id, expiresAt: a.ownerTurns + 1, multiplier };
        if (H.HeldFire.handsFull(a)) { a.status.overwatch = null; log(s, { kind: "effect", actor: a.id, text: `${a.name} drops the watch to guard.` }); }   // Overwatch (Muse-2): guarding ends the watch
        log(s, { kind: "act", actor: a.id, text: `${a.name} guards: ${Math.round(reduction * 100)}% incoming LF reduction (×${multiplier.toFixed(2)}), scaling with tempo remaining, until their next turn start.` });
        if (Bonds) Bonds.afterGuard(s, a, classH());   // Bonds: Always by Your Side
        hermitCharge(s, a, "guard");   // Blocking
      },
      // Kenjutsu K1 (Mala, R-20261213-114, -117): take Jodan, Chudan or Gedan on your own turn. It holds, free, until you change it or lose it
      // (damage.js settleStances). Whatever forbids a Guard forbids a stance; the watch and the stance do not share a pair of eyes.
      stance(s, a, act) {
        const St = s.rules.stance; if (!St?.on) return "Stances are not in use yet.";
        const name = Object.hasOwn(St.names, act.line || "") ? St.names[act.line] : null; if (!name) return "Choose the high, middle or low guard.";
        if (a.status.stance?.line === act.line) return `${a.name} already holds ${name}.`;
        if (H.grappled(s, a) || a.status.held) return "You cannot take a stance while someone holds you.";
        if (a.meditateNoGuard === a.ownerTurns) return "You cannot take a stance in a turn spent meditating.";
        if (Vows) { const no = Vows.gate(s, a, "guard", null, act, { log }); if (no) return no; }
        const spendError = spendTempo(s, a, St.ap, name); if (spendError) return spendError;
        a.status.stance = { label: name, owner: a.id, line: act.line, sinceRound: s.round, at: [a.x, a.y] };
        if (H.HeldFire.handsFull(a)) { a.status.overwatch = null; log(s, { kind: "effect", actor: a.id, text: `${a.name} drops the watch to take a stance.` }); }
        log(s, { kind: "act", actor: a.id, ability: "stance", tiles: [[a.x, a.y]], text: `${a.name} takes ${name}, the ${act.line} guard.`, why: [`Attacks that come in ${act.line} do half damage for as long as the stance lasts. Being grabbed, thrown or routed ends it.`] });
      },
      // Invisible Strings (Magenta MS2): hold the charges back or let them slip blows (free), and cut a string from beside what it holds.
      holdStrings(s, a, act) {
        const no = ClassRuntime?.magenta?.hold?.(s, a, act, H); if (no) return no;
        log(s, { kind: "act", actor: a.id, text: act.hold ? `${a.name} holds the strings' charges back.` : `${a.name} lets the strings carry them clear again.` });
      },
      pullString(s, a, act) { return ClassRuntime?.magenta ? ClassRuntime.magenta.pull(s, a, act, { ...H, spendTempo, log }) || undefined : "There is no string to pull."; },   // MS3
      cutString(s, a, act) { return ClassRuntime?.magenta ? ClassRuntime.magenta.cut(s, a, act, { ...H, spendTempo, log }) || undefined : "There is no string to cut."; },
      overwatch(s, a) {   // Overwatch (Muse-2): spend the reaction on your turn; the first foe to enter range before your next turn eats a snapshot. No Guard or dodge while watching.
        if ((a.reaction ?? 0) <= 0) return `${a.name} has no reaction left to spend on Overwatch.`;
        if (a.status.overwatch?.expiresAt > a.ownerTurns) return `${a.name} is already watching.`;
        const OW = s.rules.overwatch ?? { ap: 10, range: 4, potency: 8, owed: 25 };
        const spendError = spendTempo(s, a, OW.ap, "Overwatch"); if (spendError) return spendError;
        a.reaction -= 1;
        if (a.status.guard) { a.status.guard = null; log(s, { kind: "effect", actor: a.id, text: `${a.name} drops the guard to watch.` }); }
        if (a.status.stance) { log(s, { kind: "effect", actor: a.id, text: `${a.name} drops ${a.status.stance.label} to keep watch.` }); a.status.stance = null; }
        a.status.overwatch = { label: "Overwatch", owner: a.id, range: OW.range, potency: OW.potency, owed: OW.owed, expiresAt: a.ownerTurns + 1 };
        log(s, { kind: "act", actor: a.id, text: `${a.name} takes Overwatch (range ${OW.range}): the first foe to step inside before their next turn eats a snapshot. No Guard or dodge while watching.` });
      },
      cower(s, a) {   // interactions (Muse-2): a cornered routed unit guards instead of ending the turn bare
        if (!a.routed) return `${a.name} is not routed.`;
        if (a.guardUsedThisTurn) return "Guard is already set for this turn.";
        const spendError = spendTempo(s, a, s.rules.actionCosts.guard, "Cower"); if (spendError) return spendError;
        a.guardUsedThisTurn = true;
        a.status.guard = { label: "Cower", owner: a.id, expiresAt: a.ownerTurns + 1 };
        log(s, { kind: "act", actor: a.id, text: `${a.name} cowers: nowhere left to run, so they cover up (Guard until their next turn start).` });
      },
      recover(s, a) {
        const no = H.canRecover(s, a); if (no) return no;   // Animated Body AB1a: one predicate for the handler and the AI (Snap Back may Recover at full ΦF)
        const hyper = hasTrait(a, "hypertrophicRegeneration");
        const spend = spendTempo(s, a, s.rules.actionCosts.utility + (hyper ? 10 : 0), "Recover"); if (spend) return spend;
        a.lastRecoverTurn = a.ownerTurns;
        const sunBonus = hasTrait(a, "phototrophicRecovery") && EM?.sunlit(a.x, a.y, H.monsterCtx(s)) ? 2 : 0;
        const before = a.pf; a.pf = Math.min(a.maxPF, a.pf + s.rules.recover.amount + sunBonus);
        log(s, { kind: "act", actor: a.id, text: `${a.name} recovers ${a.pf - before} ΦF (${a.pf}/${a.maxPF})${sunBonus ? " (+2 sunlit, Phototrophic Recovery)" : ""}. Not again next turn.` });
        if (hyper && a.lf < a.maxLF) {
          const heal = Math.min(4, a.maxLF - a.lf);
          a.lf += heal;
          log(s, { kind: "heal", actor: a.id, target: a.id, text: `${a.name} regenerates ${heal} LF (Hypertrophic Regeneration).` });
        }
        // Center Self (SA1, R-20261217-47). Look from the recovering fighter's side.
        // An enemy outside two tiles cannot block this, regardless of their weapon.
        if (H.Instinct.standing(a) && !a.husk && !a.soulless && !a.projected && !a.soulOf
            && a.soul != null && a.maxSoul != null && a.soul < a.maxSoul) {
          const threat = Object.values(s.actors).some(u => H.Instinct.standing(u) && !u.notArrived
            && !u.escaped && !u.returned && !u.husk && !u.soulless
            && Math.abs(u.x - a.x) + Math.abs(u.y - a.y) <= 2 && H.stanceFor(s, a, u) === "enemy");
          if (!threat) {
            const gain = Math.min(4, a.maxSoul - a.soul);
            a.soul += gain;
            log(s, { kind: "act", actor: a.id, target: a.id, spiritual: true, amount: gain,
              text: `${a.name} centers their spirit (+${gain} soul).`,
              why: ["Unthreatened recovery steadies the soul toward its starting strength."] });
          }
        }
        const snap = H.snapBack(s, a); if (snap) log(s, { kind: "heal", actor: a.id, target: a.id, text: snap.text, why: ["Animated Body: once a battle, a Recover straightens one injury grade (worst first, then legs, arms, head)."] });
        H.Kaipo?.rested(s, a);
      },
    };
    for (const type of Object.keys(family)) if (Object.prototype.hasOwnProperty.call(K.handlers, type)) throw new Error(`action type ${type} is installed twice (actions-turn.js)`);
    Object.assign(K.handlers, family);
    // Qualifier cards QC3 (claude-qualifier-cards-spec, slice QC3): the engine-only action card
    // for recover in drawer "act". Reference rows come from the built-in AI's candidates; when
    // the AI does not propose it, one extra row stands in, judged by preview. No handler change,
    // no menu change; ui.js is not touched.
    const judge = (s, act, extra, label, cost, help) => {
      const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
      return { act, label, cost, off: !pv.ok, why: pv.ok ? "" : pv.error, help };
    };
    const refRows = (s, a, extra, type) => (extra.candidates ?? H.candidates(s, a.id))
      .filter((c) => c.type === type)
      .map((c) => { const { vowGain, ...act } = c; return act; });
    const cards = {
      stance: { type: "stance", drawer: "act", options(s, a, extra = {}) {   // Kenjutsu K1: one row for each guard not already held
        const St = s.rules.stance; return Object.keys(St?.on ? St.names : {}).filter((guard) => a.status.stance?.line !== guard).map((guard) =>
          judge(s, { type: "stance", actor: a.id, line: guard }, extra, `${St.names[guard]}, the ${guard} guard · ${St.ap} AP`, St.ap, `Halve attacks that come in ${guard}.`));
      } },
      holdStrings: { type: "holdStrings", drawer: "act", options(s, a, extra = {}) {
        return (ClassRuntime?.magenta?.rows?.(s, a, H) || []).filter((r) => r.act.type === "holdStrings").map((r) => judge(s, r.act, extra, r.label, 0, r.why)); } },
      pullString: { type: "pullString", drawer: "act", options(s, a, extra = {}) {
        return (ClassRuntime?.magenta?.rows?.(s, a, H) || []).filter((r) => r.act.type === "pullString").map((r) => judge(s, { ...r.act, to: r.tiles[0] }, extra, r.label, r.ap, r.why)); } },
      cutString: { type: "cutString", drawer: "act", options(s, a, extra = {}) {
        return (ClassRuntime?.magenta?.rows?.(s, a, H) || []).filter((r) => r.act.type === "cutString").map((r) => judge(s, r.act, extra, r.label, r.ap, r.why)); } },
      recover: { type: "recover", drawer: "act", options(s, a, extra = {}) {
        const cost = s.rules.actionCosts.utility + (hasTrait(a, "hypertrophicRegeneration") ? 10 : 0);
        const label = `Recover · ${cost} AP`;
        const help = "Restore ΦF for action points.";
        const ref = refRows(s, a, extra, "recover");
        if (ref.length) return ref.map((act) => judge(s, act, extra, label, cost, help));
        return [judge(s, { type: "recover", actor: a.id }, extra, label, cost, help)];
      } },
      digOut: { type: "digOut", drawer: "act", options(s, a, extra = {}) {
        const targets = Object.values(s.actors).filter(u => u.status?.buried && !u.defeated && (u.id === a.id || (u.side === a.side && H.dist(s,a.x,a.y,u.x,u.y) <= 1)));
        return targets.map(u => judge(s, { type: "digOut", actor: a.id, target: u.id }, extra, `Dig Out · ${u.name}`, u.id === a.id ? a.tempo : 4, u.id === a.id ? "Spend the turn digging yourself out." : "Free an adjacent buried ally for 4 AP."));
      } },
    };
    H.actionCards ||= {};
    for (const type of Object.keys(cards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-turn.js)`);
    Object.assign(H.actionCards, cards);
  })();
});
