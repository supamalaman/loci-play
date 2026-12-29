"use strict";
// Actions, the field family: touristPhoto, touristExit, touristDepart, callCut, placeTrap, disarm, plantOrgonite, mendVerb, tendVerb, salvageVerb, chooseVerse, discardVerse, dismissUlaula, harvest, jackIn, interact.
// Split out of actions.js on 2026-11-11 (tools/split-actions.mjs, action seams A2; the map is tools/action-families.json,
// the lookup docs/action-families.md). Not a module in its own right and not in engine.js's ENGINE_PARTS: actions.js
// installs it with the host object H and K, the names actions.js has in its own scope (K.handlers is the action table).
// It adds its handlers to that table, and refuses an action type that is already there. Function bodies are exactly as
// they were in actions.js. To add an action to this family: write its handler below and take any new name from H or K.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).actionsField = install;
})(typeof self !== "undefined" ? self : this, function install(H, K) {
  return (function () {
    const { Director, Performers, Traps, Vows, ab, actorAt, checkOutcome, classH, dist, hasSight, hasTrait, inside, log, spendTempo, tileAt } = H;
    const { OG, Orders, VerbTech, apply, targeting } = K;
    const Terminal = typeof module === "object" && module.exports ? require("../cartridge/terminal.js") : globalThis.ConceptCombatTerminal;
    H.Interact = typeof module === "object" && module.exports ? require("../interact/interact.js") : globalThis.ConceptCombatInteract || null;   // turns.js asks it what a sit is owed
    const family = {
      perform(s, a) {   // Sumo S2 (crowd/perform deed): play to the crowd. 20 AP and 1 Inspiration, once a battle; Fame's perform row reads inspirationPerformed.
        if (s.modeSetup?.mode !== "sumo") return "There is no crowd here: a performance needs the bout.";
        if (s.crowdPerformed?.[a.id]) return `${a.name} has performed for this crowd already.`;
        if (!H.Inspiration || H.Inspiration.of(a) < 1) return "Performing takes 1 Inspiration.";
        const ap = s.phase === "bout" ? 0 : 20;   // TR1: a pick bout has no turns, so nothing to spend but the Inspiration
        if ((a.tempo || 0) < ap) return "Performing takes 20 action points.";
        if (ap) { const spendError = spendTempo(s, a, ap, "Perform"); if (spendError) return spendError; }
        if (!H.Inspiration.spend(s, a, 1, "perform")) return "Performing takes 1 Inspiration.";
        (s.crowdPerformed ||= {})[a.id] = true;
        log(s, { kind: "performance", actor: a.id, tiles: [[a.x, a.y]], text: `${a.name} turns to the crowd and performs: the dohyō roars.`, why: [`${ap ? "20 AP and " : ""}1 Inspiration, spent on the crowd. Fame remembers a performance.`] });
      },
      touristPhoto(s,a,act) { return H.Tourist.photo(s,a,act,H.touristH()); },
      touristExit(s,a,act) { return H.Tourist.exit(s,a,act,H.touristH()); },
      pipStudy(s,a,act) { return H.Pip.study(s,a,act,H.pipH()); },
      pipExit(s,a,act) { return H.Pip.exit(s,a,act,H.pipH()); },
      touristDepart(s,a) { return H.Tourist.depart(s,a); },
      callCut(s, a) { return Director ? Director.callCut(s, a, H) : "No camera." },   // the Director's early wrap: his own out-of-turn action, always a dud
      placeTrap(s, a, act) {   // C9: hide a trap on your own tile or an adjacent open one
        if (!Traps) return "Traps are unavailable.";
        if (!Traps.canSet(a)) return "Only a trapper sets traps: the Ninja, the Thief, the Ranger, the Surveyor, the Soldier, or anyone Tinkerer.";
        if (Vows) { const no = Vows.refuses(s, a, "placeTrap"); if (no) return no; }
        const [tx, ty] = act.at || [a.x, a.y];
        if (!inside(s, tx, ty) || dist(s, a.x, a.y, tx, ty) > 1) return "Set a trap on your own tile or one beside you.";
        if (tileAt(s, tx, ty).blocksMove) return "A trap needs ground someone can walk onto.";
        const there = actorAt(s, tx, ty); if (there && there.id !== a.id) return "Someone is standing there.";
        if (Traps.live(s.traps, tx, ty).length) return "A trap is already hidden there.";
        const spendError = spendTempo(s, a, Traps.rules.placeAp, "Set a trap"); if (spendError) return spendError;
        const seenBy = Object.values(s.actors).filter(u => !u.defeated && u.side !== a.side && hasSight(s, u.x, u.y, tx, ty));
        const seen = seenBy.length > 0;
        const trap = Traps.make({ x: tx, y: ty, owner: a.id, ownerSide: a.side, seen });
        (s.traps ||= []).push(trap); (s.trapLog ||= []).push({ placer: a.id, x: tx, y: ty, hidden: trap.hidden });
        // Only those who could see it being set are told where it is.
        log(s, { kind: "trap", actor: a.id, tiles: seen ? [[tx, ty]] : [], placed: true, hidden: trap.hidden, text: seen ? `${a.name} sets a trap at (${tx},${ty}) in plain sight.` : `${a.name} sets a trap, unseen.`,
          why: [seen ? "An enemy could see the tile: the trap is only 30% hidden." : "No enemy could see the tile: the trap is 90% hidden."] });
        if (!s.preview && a.side === "player" && seenBy.length) H.Rep?.noteDeed?.(s, "trap", { actor: a, witnessIds: seenBy.map(u => u.id), why: "You set a trap in plain sight." });
      },
      disarm(s, a, act) {   // C14: 50-100 AP (overclock debt allowed), at least 50 in hand, adjacent, and spotted
        if (!Traps) return "Traps are unavailable.";
        const D = Traps.rules.disarm, [tx, ty] = act.at || [];
        if ((a.tempo ?? 0) < D.minAp) return `Disarming needs at least ${D.minAp} action points.`;
        const tp = Traps.live(s.traps, tx, ty).find(t => t.ownerSide !== a.side);
        if (!tp || !Traps.known(a, tp)) return "You have not spotted a trap there.";
        if (Math.max(Math.abs(a.x - tx), Math.abs(a.y - ty)) > 1) return "Get beside the trap to disarm it.";
        s.disarmN = (s.disarmN || 0) + 1;
        const tinkerer = hasTrait(a, D.trait), attempt = Traps.disarmAttempt(s.seed, a.id, s.disarmN, tinkerer), tempoBefore = a.tempo;
        const spendError = spendTempo(s, a, attempt.cost, "Disarm", true); if (spendError) { s.disarmN -= 1; return spendError; }
        (s.disarmLog ||= []).push({ actor: a.id, x: tx, y: ty, cost: attempt.cost, tempoBefore, debt: Math.max(0, attempt.cost - tempoBefore), tinkerer, ok: attempt.ok });
        if (attempt.ok) tp.spent = tp.disarmed = true;
        log(s, { kind: "disarm", actor: a.id, tiles: [[tx, ty]], ok: attempt.ok, text: attempt.ok ? `${a.name} disarms the trap at (${tx},${ty}).` : `${a.name} fails to disarm the trap at (${tx},${ty}); it stays armed.`,
          why: [`${Math.round(attempt.chance * 100)}% chance${tinkerer ? " (Tinkerer +30%)" : ""}; it took ${attempt.cost} action points.`] });
      },
      plantOrgonite(s, a, act) {
        const O = OG(); if (!O) return "Orgonite is unavailable.";
        const at = act.at || [];
        const no = O.plantError(s, a, at); if (no) return no;
        const spend = spendTempo(s, a, O.RULES.ap, O.COPY.plant); if (spend) return spend;
        s.orgonite = s.orgonite || { player: 0, enemy: 0 };
        s.orgonite[a.side] = Math.max(0, (s.orgonite[a.side] || 0) - 1);
        s.arena.objects.push(O.makeTower(s, a, at[0], at[1]));
        log(s, { kind: "build", actor: a.id, tiles: [at], text: `${a.name} plants an ${O.RULES.name} at (${at[0]},${at[1]}) (${O.RULES.hp} HP).`, why: [O.COPY.help] });
        // OT1: Grounded the Leap — active Vow + field covers an observed/known enemy teleporter → +1 Inspiration (max 1/round).
        if (!s.preview && Vows?.live?.(s, a)?.length && H.Inspiration?.cash) {
          const teleporter = Object.values(s.actors || {}).find((u) => {
            if (!u || u.defeated || u.side === a.side) return false;
            if (!O.inField(s.arena.objects, u.x, u.y)) return false;
            const leaps = /^(slipBubble|carryTheBubble|warpRelocate|warpCarry)$/;
            const watched = Object.keys(s.observedAt?.[a.id]?.[u.id] || {});
            const seenCast = watched.some((id) => leaps.test(id));
            const seen = seenCast || (s.observedAbilities?.[a.id] || []).some((e) => e && typeof e === "object" && e.actor === u.id && leaps.test(e.ability || ""));
            const revealed = (s.insight?.knowledge?.[a.id]?.[u.id]?.revealed || []).includes("warp_metric");
            return seen || revealed;   // hidden primary/secondary is not known (spec §1.1)
          });
          if (teleporter) H.Inspiration.cash(s, a, O.COPY.groundedLeap);
        }
      },
      mendVerb(s, a, act) {   // verb 10 MEND: contact care for the living (+8 LF, downgrades one injury); S2 Field Medic / Gentle Hands via mendApFor/mendHealFor
        const VT = VerbTech(); if (!VT) return "No verbs today.";
        const spent = VT.spentText(a); if (spent) return spent;   // D12: four a battle, refused before the price
        const t = s.actors[act.target];
        const baseAp = VT.mendApFor ? VT.mendApFor(a) : VT.RULES.mendAp;
        const ap = Math.round(baseAp * H.costMul(s, a));   // costMul: a slimed unit pays x1.5, a held one x2 (loop#1a250f6c82c)
        if ((a.tempo || 0) < ap || (a.pf || 0) < VT.RULES.mendPhi) return `MEND needs ${ap} tempo + ${VT.RULES.mendPhi} ΦF.`;
        const zones = t && !t.defeated ? H.Injury?.woundedZones(t) || [] : [];
        if (act.zone && !zones.includes(act.zone)) return "MEND that zone? It holds no wound.";
        a.tempo -= ap; a.pf -= VT.RULES.mendPhi;
        const low = !!t && (t.lf ?? 0) < (t.maxLF || 100) * 0.25;
        const r = VT.mend(s, a, t, zones.length > 0);
        if (!r.ok) { a.tempo += ap; a.pf += VT.RULES.mendPhi; return r.error; }
        VT.noteUse(a);
        log(s, { kind: "verb", verb: 10, actor: a.id, target: t.id, text: r.text });
        if (low && !s.preview) Orders()?.onSave(s, a.id, H);   // admiration: a save (MEND landing under 25%)
        if (zones.length) H.Injury?.downgrade(s, a, t, act.zone);
      },
      tendVerb(s, a, act) {   // verb 9 TEND: raise a downed ally at 1 LF (or Marrow Bank 25%), or steady bleeding — once each
        const VT = VerbTech(); if (!VT) return "No verbs today.";
        const spent = VT.spentText(a); if (spent) return spent;   // D12: four a battle, refused before the price
        const t = s.actors[act.target];
        const baseAp = VT.tendApFor ? VT.tendApFor(a) : VT.RULES.tendAp;
        const phi = VT.tendPhiFor ? VT.tendPhiFor(a) : VT.RULES.tendPhi;
        const ap = Math.round(baseAp * H.costMul(s, a));   // costMul: a slimed unit pays x1.5, a held one x2 (loop#1a250f6c82c)
        if ((a.tempo || 0) < ap || (a.pf || 0) < phi) return `TEND needs ${ap} tempo + ${phi} ΦF.`;
        a.tempo -= ap; a.pf -= phi;
        const fail = (error) => { a.tempo += ap; a.pf += phi; return error; };
        const r = VT.tend(s, a, t);
        if (r.ok) { VT.noteUse(a); log(s, { kind: "verb", verb: 9, actor: a.id, target: t.id, text: r.text }); if (!s.preview) Orders()?.onSave(s, a.id, H); checkOutcome(s); return; }   // admiration: a raise is a save
        if (t && !t.defeated && t.side === a.side && t.id !== a.id) {   // stabilize-the-standing
          const zones = H.Injury?.woundedZones(t) || [];
          if (!zones.length) return fail(r.error);
          if ((s.tendRaised || {})[t.id]) return fail(`${t.name} has been tended once already this battle.`);
          if (Math.max(Math.abs(t.x - a.x), Math.abs(t.y - a.y)) > 1) return fail(`${t.name} is too far to reach.`);
          if (!zones.some((z) => !t.injuries[z].s)) return fail(`${t.name}'s wounds are already steady.`);
          VT.noteUse(a); H.Injury?.stabilize(s, a, t);
          return;
        }
        return fail(r.error);
      },
      salvageVerb(s, a, act) {   // verb 14 SALVAGE: strip a corpse in reach for kiln parts (R-20261214-01); Salvager's Eye / Scavenger's Gut via salvageApFor
        const VT = VerbTech(); if (!VT) return "No verbs today.";
        const spent = VT.spentText(a); if (spent) return spent;   // D12: four a battle, refused before the price
        const ap = Math.round(VT.salvageApFor(a) * H.costMul(s, a));   // costMul: a slimed unit pays x1.5, a held one x2 (loop#1a250f6c82c)
        if ((a.tempo || 0) < ap) return `SALVAGE needs ${ap} tempo.`;
        a.tempo -= ap;
        const r = VT.salvage(s, a, act.target);
        if (!r.ok) { a.tempo += ap; return r.error; }
        VT.noteUse(a);
        log(s, { kind: "verb", verb: 14, actor: a.id, target: r.corpse, text: r.text });
      },
      chooseVerse(s,a,act){return Performers.choose(s,a,act.ability);},
      discardVerse(s,a,act){
        const v=a.status?.verse;if(!v)return "No verse is held.";
        if(v.kind==="freestyle"&&a.character==="rapper"&&!a.status.wordplayUsed){a.status.wordplayUsed=true;const ids=classH().borrowPool(s,a,false).filter(id=>id!==v.id);if(ids.length){v.id=Performers.draw(s,a,ids,1)[0];v.choices=[v.id];v.mustTake=true;log(s,{kind:"performance",actor:a.id,text:`Wordplay redraws ${ab(v.id).name}; the one redraw is spent.`});return;}}
        if(v.mustTake&&targeting(s,a.id,v.id).legal.some(q=>apply(s,{type:"ability",actor:a.id,ability:v.id,target:q.at},{preview:true}).ok))return "Wordplay's second draw must be delivered.";
        if(v.freeAp){a.pf=Math.min(a.maxPF,a.pf+ab("freestyle").cost*.5);log(s,{kind:"performance",actor:a.id,text:"The undelivered line returns half its ΦF; the action remains spent."});}
        delete a.status.verse;log(s,{kind:"performance",actor:a.id,text:"The held verse is discarded."});
      },
      dismissUlaula(s,a){   // R6 (Mala, 2026-10-22): the staged free dismiss. Free: no tempo spent.
        const bm = a.birdMountain;
        if (!bm?.red) return "ʻUlaʻula is not lit.";
        if (bm.vows?.neverQuench) return "Sworn: Never-Quench cannot be dismissed.";
        bm.red = null;
        log(s, { kind: "martial", actor: a.id, text: `${a.name} lets the red go out.` });
      },
      harvest(s, a, act) {   // SN1b: take the dormant Šammu nikitti root. 30 AP and 10 LF, adjacent, pack room;
        const SH = typeof module === "object" && module.exports ? require("../mythic-plants/sammu.js") : globalThis.ConceptCombatSammu;   // resolve.js and turns.js read the same module the same way
        if (!SH) return "The harvest is unavailable.";
        const obj = (s.arena.objects || []).find((o) => o.id === act.object);
        const bad = SH.harvestError(s, a, obj); if (bad) return bad;
        return SH.applyHarvest(s, a, obj, { spendTempo, log }) || undefined;
      },
      jackIn(s, a, act) { return Terminal.use(s, a, act, H); },
      interact(s, a, act) { return H.Interact ? H.Interact.use(s, a, act, H) : "There is nothing to use here."; },   // IX1: a thing beside you, by its tile (interact/interact.js)
    };
    for (const type of Object.keys(family)) if (Object.prototype.hasOwnProperty.call(K.handlers, type)) throw new Error(`action type ${type} is installed twice (actions-field.js)`);
    Object.assign(K.handlers, family);
    // Action seams card (R-20261110-46): harvest, one row per adjacent living Šammu root. Card in
    // drawer "observe": SN1c's site UI sends these rows from the observe menu (`if (it.id === "harvest")`).
    // No menu change and no ui.js in this slice.
    const harvestCards = {
      harvest: { type: "harvest", drawer: "observe", options(s, a, extra = {}) {
        const SH = typeof module === "object" && module.exports ? require("../mythic-plants/sammu.js") : globalThis.ConceptCombatSammu;
        if (!SH) return [];
        const rows = [];
        for (const o of (s.arena.objects || [])) {
          if (o.kind !== "plant" || o.type !== "sammuNikitti" || o.dead || !(o.hp > 0)) continue;
          if (Math.max(Math.abs(a.x - o.x), Math.abs(a.y - o.y)) > 1) continue;
          const act = { type: "harvest", actor: a.id, object: o.id };
          const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
          rows.push({ act, label: `Harvest Šammu nikitti → (${o.x},${o.y})`, cost: 30, off: !pv.ok, why: pv.ok ? "" : pv.error, help: "Take the dormant root: 30 AP, 10 LF, one mouthful in the pack." });
        }
        return rows;
      } },
    };
    // Pip cards (muse-cartoon-cataclysm-spec#CC1): Pip is AI-driven, so the menu never offers these rows;
    // the cards exist so every installed action has one (A3d), and the observe drawer can render a row if asked.
    const pipCards = {
      pipStudy: { type: "pipStudy", drawer: "act", options(s, a, extra = {}) {
        if (!H.Pip?.is(a)) return [];
        return [];
      } },
      pipExit: { type: "pipExit", drawer: "act", options(s, a, extra = {}) {
        if (!H.Pip?.is(a)) return [];
        return [];
      } },
    };
    const performCards = {
      perform: { type: "perform", drawer: "act", options(s, a, extra = {}) {
        if (s.modeSetup?.mode !== "sumo") return [];
        const ap = s.phase === "bout" ? 0 : 20, off = s.crowdPerformed?.[a.id] ? `${a.name} has performed for this crowd already.` : (H.Inspiration?.of(a) || 0) < 1 ? "Performing takes 1 Inspiration." : (a.tempo || 0) < ap ? "Performing takes 20 action points." : "";
        return [{ act: { type: "perform", actor: a.id }, label: `Perform for the crowd · ${ap ? "20 AP · " : ""}1 Inspiration`, cost: ap, off: !!off, why: off, help: "Play to the crowd once this bout: Fame remembers a performance." }];
      } },
    };
    const interactCards = {
      jackIn: { type: "jackIn", drawer: "interact", options(s, a, extra = {}) { return Terminal.rows(s, a, H, extra.preview || H.preview); } },
      interact: { type: "interact", drawer: "interact", options(s, a, extra = {}) { return H.Interact ? H.Interact.rows(s, a, H, extra.preview || ((st, ac) => H.preview(st, ac))) : []; } },
    };
    H.actionCards ||= {};
    for (const type of Object.keys(interactCards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-field.js)`);
    Object.assign(H.actionCards, interactCards);
    for (const type of Object.keys(pipCards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-field.js)`);
    Object.assign(H.actionCards, pipCards);
    for (const type of Object.keys(harvestCards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-field.js)`);
    Object.assign(H.actionCards, harvestCards);
    for (const type of Object.keys(performCards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-field.js)`);
    Object.assign(H.actionCards, performCards);
  })();
});
