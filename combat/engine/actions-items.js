"use strict";
// Actions, the items family: takeFromCart, dropItem, digBackpack, cook, playCard, showHand, useItem, catchFish.
// Split out of actions.js on 2026-11-11 (tools/split-actions.mjs, action seams A2; the map is tools/action-families.json,
// the lookup docs/action-families.md). Not a module in its own right and not in engine.js's ENGINE_PARTS: actions.js
// installs it with the host object H and K, the names actions.js has in its own scope (K.handlers is the action table).
// It adds its handlers to that table, and refuses an action type that is already there. Function bodies are exactly as
// they were in actions.js. To add an action to this family: write its handler below and take any new name from H or K.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).actionsItems = install;
})(typeof self !== "undefined" ? self : this, function install(H, K) {
  return (function () {
    const { C, ClassRuntime, Climate, accountItems, actorAt, barrierAt, checkOutcome, dist, hasSight, inside, log, pickupRules, saveWildWorld, spendTempo, tileAt, wildRules,
      wildSnapshot } = H;
    // NOTE: no `const { Injury } = H` here. The injury part installs after the actions part
    // (ENGINE_PARTS order in queries.js), so an install-time destructure would freeze undefined;
    // read H.Injury at call time like actions.js does.
    const { Cooking, Orders, hermitCharge } = K;
    // Masks MSK1 (muse-masks-and-scholar-spec T1-T3, D1/D4/D5). A mask rides in unit.masks, never in the inventory, so it takes no item slot.
    // Putting one on hides the wearer (stealth.js putOnMask) and costs the utility price; taking it off is free. Its songs answer once a reveal has unlocked it.
    function donDoffMask(s, a, item, maskDef) {
      const worn = a.status?.mask;
      if (worn && worn.id !== item) return `One head, one mask: take off the ${accountItems?.masks?.[worn.id]?.name || worn.id} first.`;
      if (worn) {
        H.Stealth.takeOffMask(a);
        log(s, { kind: "mask", actor: a.id, text: `${a.name} takes off the ${maskDef.name}.` });
        return;
      }
      const spendError = spendTempo(s, a, s.rules.actionCosts.utility ?? 10, `Don the ${maskDef.name}`); if (spendError) return spendError;
      const songs = maskDef.effect?.resonance || [], open = (s.unlockedMasks || []).includes(item), hidden = H.Stealth.putOnMask(a, item, open ? songs : [], songs.length > 0);
      const lines = [`${a.name} dons the ${maskDef.name}${hidden ? " and is concealed" : ", but a foe already knows that face"}.`];
      if (songs.length) lines.push(open ? `It remembers ${songs.map((id) => C.abilities[id]?.name || id).join(" and ")}.` : "Its song stays silent this battle: a foe has to see through it first, and then it sings in later battles.");
      log(s, { kind: "deed", deed: "wentMasked", actor: a.id, text: lines.join(" ") });
    }
    const family = {
      takeFromCart(s, a, act) {   // an ally beside the Maid takes an item out of her cart (Mala, 2026-10-14; classes/class-runtime.js cartOf)
        const maid = s.actors[act.from], cart = ClassRuntime?.cartOf?.(s, maid);
        if (!maid || maid.defeated || !cart) return "There is no Maid's cart to take from.";
        if (maid.side !== a.side || maid.id === a.id) return "Only an ally can take from her cart, and not the Maid herself (she uses Restore).";
        if (Math.max(Math.abs(maid.x - a.x), Math.abs(maid.y - a.y)) > 1) return "Stand beside her to reach the cart.";
        const at = (cart.stored || []).findIndex((x, i) => x.kind === "item" && (act.item == null || x.item === act.item) && (act.index == null || i === act.index));
        if (at < 0) return "There is no item like that in the cart.";
        if ((a.inventory || []).length >= (a.inventoryCapacity || 0)) return `Your hands are full (${a.inventoryCapacity || 0} slots).`;
        const spendError = spendTempo(s, a, s.rules.actionCosts.utility ?? 10, "Take from the cart"); if (spendError) return spendError;
        const [taken] = cart.stored.splice(at, 1); a.inventory = [...(a.inventory || []), taken.item];
        log(s, { kind: "pickup", actor: a.id, item: taken.item, from: maid.id, text: `${a.name} takes ${taken.name} from ${maid.name}'s cart.`, why: [`${cart.stored.length}/3 left in the cart.`] });
      },
      dropItem(s, a, act) {   // set down a carried item and leave it (Mala, 2026-10-18: no way to get rid of pack items mid-battle)
        const item = act.item, i = (a.inventory || []).indexOf(item);
        if (i < 0) return "You are not carrying that item.";
        const name = accountItems?.consumables?.[item]?.name || wildRules?.data?.items?.[item]?.name || pickupRules?.sources?.[item]?.name || item;
        a.inventory = [...(a.inventory || [])]; a.inventory.splice(i, 1);
        Orders?.()?.settle(s, a);   // Crossings K1: a dropped served dish is no longer the one they were served
        log(s, { kind: "dropItem", actor: a.id, item, text: `${a.name} drops ${name} and leaves it behind.` });
      },
      // Dig in Backpack (Q2, PACK_AND_CARE.md; R-20261128-13, R-20261203-06): the account player pays the utility price to move one
      // reserve copy (s.backpack, the post-pack stash passed to create as opts.backpack) into a free pack slot, once an owner turn, and gives up the rest
      // of the turn's voluntary movement (digLock, conditions.js). Never into debt. The account side settles in ui.js (Loot.digAndSave).
      digBackpack(s, a, act) {
        const item = act.item, R = s.backpack?.[a.id], def = accountItems?.consumables?.[item], name = def?.name || item;
        if (a.id !== "player" || a.side !== "player") return "Only you can dig in your own backpack.";
        const held = (x) => x && (x.until == null || x.until >= a.ownerTurns);
        if (held(a.status?.cuffed) || held(a.status?.detained)) return "Cuffed hands can't dig in a backpack.";
        if (a.status?.scribedItemLock?.expiresAt > a.ownerTurns) return "Items are restricted by a scribed effect.";
        if (a.digLock === a.ownerTurns) return "You have already dug in your backpack this turn.";
        if (!def || def.outsideBattle) return `${name} is used between battles, not dug out in one.`;
        if (!(R?.[item] > 0)) return `There is no ${name} left in your backpack.`;
        if ((a.inventory || []).length >= (a.inventoryCapacity ?? 2)) return "Your pack is full: use Drop item to free a slot first.";
        const spent0 = a.tempoSpent || 0, spendError = spendTempo(s, a, s.rules.actionCosts.utility, "Dig in Backpack"); if (spendError) return spendError;   // spendTempo applies the hold multiplier
        const price = (a.tempoSpent || 0) - spent0;
        R[item] -= 1; if (!R[item]) delete R[item];
        a.inventory = [...(a.inventory || []), item]; a.dug = { ...(a.dug || {}), [item]: (a.dug?.[item] || 0) + 1 }; a.digLock = a.ownerTurns;
        log(s, { kind: "digBackpack", actor: a.id, item, text: `${a.name} digs ${name} out of the backpack.`,
          why: [`${price} action points, and no more moving this turn: digging costs the rest of your movement.`, `${R[item] || 0} left in the backpack.`] });
      },
      // Cook in battle (Mala, 2026-10-25; account/cooking.js): anyone makes the field recipes, cooks make every recipe. The
      // ingredients come out of the pack and the dish goes back in, so a pack never grows; the AI never cooks.
      cook(s, a, act) {
        const K = Cooking(); if (!K) return "Cooking is unavailable.";
        const held = (x) => x && (x.until == null || x.until >= a.ownerTurns);
        if (held(a.status?.cuffed) || held(a.status?.detained)) return "Cuffed hands can't cook.";
        const isCook = K.isCook(a), r = K.cook(a.inventory || [], act.recipe, { inBattle: true, cook: isCook });
        if (!r.ok) return r.reason;
        // I-11 / A13: wet tile +10 AP (fire struggles); Hearth Cook −5 AP/rank and at rank 2 drops the wet penalty.
        // Floor 10 is for the ordinary cook table; Chef Knives cookApOverride (5) must stay below that floor.
        let wet = false;
        if (Climate && s.weatherState && s.arena?.map) {
          try { wet = !!Climate.microclimate(s.arena, Climate.sky?.(s) || s.weatherState)?.at?.(a.x, a.y)?.wet; }
          catch { wet = false; }
        }
        const ap = K.battleCookAp(a, r.recipe, wet);
        const spendError = spendTempo(s, a, ap, `Cook ${r.recipe.name}`); if (spendError) return spendError;
        const nameOf = (id) => accountItems?.consumables?.[id]?.name || id, used = r.used.map((k) => a.inventory[k]);
        a.inventory = [...r.rest, r.out];
        log(s, { kind: "cook", actor: a.id, item: r.out, used, text: `${a.name} cooks ${nameOf(r.out)} from ${used.map(nameOf).join(" and ")}.`,
          why: [`${ap} action points${isCook ? " (a cook: every recipe works mid-battle)" : " (a field recipe: anyone can make it mid-battle)"}.`, r.recipe.teach].filter(Boolean) });
      },
      // Battle Cards (engine/cards.js, specs/CARDS.md 3.2 and 18.4): one door for the player and the AI. No AP, no phi, no reaction, no window.
      playCard(s, a, act) { return H.Cards.play(s, a, act); },
      showHand(s, a) { return H.Cards.showHand(s, a); },
      useItem(s, a, act) {
        const USABLE = new Set(["hire", "heal", "phiForce", "healAdjacentAllies", "actionPoints", "observe", "placeBarrier", "blockSightTiles", "ultCharge", "autoCorrectQuestion"]);   // effect keys this handler applies; S4/S5 extend it as they wire theirs
        const item = act.item, at = act.target || [a.x, a.y];
        const held = (x) => x && (x.until == null || x.until >= a.ownerTurns);
        if(a.status?.scribedItemLock?.expiresAt>a.ownerTurns) return "Items are restricted by a scribed effect.";
        if (held(a.status?.cuffed) || held(a.status?.detained)) return "Cuffed hands can't use items.";
        const maskDef = accountItems?.masks?.[item];
        if (maskDef) return (a.masks || []).includes(item) ? donDoffMask(s, a, item, maskDef) : "You don't have that mask.";   // MSK1: put on and taken off, never used up
        const watched = Object.values(s.actors).some((u) => u.side !== a.side && !u.defeated && u.primary === "legitimacy" && u.secondary === "constraint" && Math.abs(u.x - a.x) + Math.abs(u.y - a.y) <= 1);
        if (watched) return "Not on my watch: an adjacent officer bars consumables.";
        if (!a.inventory.includes(item)) return "You are not carrying that item.";
        const accountItem = accountItems?.consumables?.[item];
        if (accountItem && !accountItem.effect?.wild) {
          const effect = accountItem.effect || {};
          if (effect.hire) { const err = H.Hires.call(s, a, item, accountItem); if (err) return err; (s.usedItemsLog ||= []).push({ actor: a.id, item }); return; }   // a merc contract or a letter of safe conduct (engine/hires.js)
          if (effect.rejuvenate) {   // SN1b: Šammu nikitti, the eaten mouthful (mythic-plants/sammu.js). Gates above
            const SH = typeof module === "object" && module.exports ? require("../mythic-plants/sammu.js") : globalThis.ConceptCombatSammu;   // resolve.js and turns.js read the same module the same way
            if (!SH) return `${accountItem.name} cannot be used in a fight.`;
            const pv = SH.eatPreview(s, a, act, { hasSight, C, Injury: H.Injury });
            if (pv.error) return pv.error;
            const useAp = Cooking()?.useCost(item, s.rules.actionCosts.utility, a) ?? s.rules.actionCosts.utility;   // legendary: 5 AP, the normal door's price
            const spendError = spendTempo(s, a, useAp, `Use ${accountItem.name}`); if (spendError) return spendError;
            SH.applyEat(s, a, item, pv.thief, { log, Injury: H.Injury, hermitCharge });
            (s.usedItemsLog ||= []).push({ actor: a.id, item });
            return;
          }
          if (effect.negateHit) return `${accountItem.name} works by itself: carry it.`;
          if (!Object.keys(effect).some((k) => USABLE.has(k))) return `${accountItem.name} cannot be used in a fight.`;   // flower-jars S2: unwired keys refuse instead of consuming silently
          const range = effect.placeBarrier || effect.blockSightTiles || effect.observe ? 4 : 0;
          if (!inside(s, at[0], at[1]) || dist(s, a.x, a.y, at[0], at[1]) > range) return `Choose a tile within ${range} spaces.`;
          const hurtBeside = effect.healAdjacentAllies ? Object.values(s.actors).filter((u) => u.id !== a.id && u.side === a.side && !u.defeated && !u.notArrived && !u.status?.buried && u.lf < u.maxLF && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= 1) : [];
          const lfFull = effect.heal && a.lf >= a.maxLF, pfFull = effect.phiForce && a.pf >= a.maxPF;
          const buff = accountItem.buff;
          const otherBenefit = buff && (buff.kind !== "clear" || a.status.poison);
          if (lfFull && !otherBenefit && !hurtBeside.length && (!effect.phiForce || pfFull)) return "Life Force is already full.";
          if (pfFull && !otherBenefit && !effect.heal) return "ΦF is already full.";
          if (effect.ultCharge && (a.ultimateCharge || 0) >= s.rules.ultimateChargeMax) return "Your ultimate charge is already full.";
          if (effect.placeBarrier && (actorAt(s, at[0], at[1]) || barrierAt(s, at[0], at[1]) || tileAt(s, at[0], at[1]).blocksMove)) return "Choose an empty floor tile for the sandbag.";
          const useAp = Cooking()?.useCost(item, s.rules.actionCosts.utility, a) ?? s.rules.actionCosts.utility;   // food by preparation, other consumables 10 AP or 5 for legendary (account/cooking.js)
          const spendError = spendTempo(s, a, useAp, `Use ${accountItem.name}`); if (spendError) return spendError;
          a.inventory.splice(a.inventory.indexOf(item), 1);
          // Only a paid use may replace the user's previous item buff. It belongs to this battle.
          if (buff) {
            const prior = accountItems.consumables[s.itemBuffs?.[a.id]];
            const replaced = prior ? ` Replaces the effect of ${prior.name}.` : "";
            let applied = buff.text;
            if (buff.kind === "clear") {
              if (s.itemBuffs) delete s.itemBuffs[a.id];
              applied = a.status.poison ? "Poison cleared." : "No poison to clear.";
              a.status.poison = null;
            } else (s.itemBuffs ||= {})[a.id] = item;
            log(s, { kind: "item", actor: a.id, text: `${accountItem.name}. ${applied}${replaced}` });
          }
          if (effect.ultCharge) { const n = Math.min(effect.ultCharge, s.rules.ultimateChargeMax - (a.ultimateCharge || 0)); a.ultimateCharge = (a.ultimateCharge || 0) + n; log(s, { kind: "item", actor: a.id, text: `${accountItem.name}: +${n} ultimate charge.` }); }
          if (effect.heal && a.lf < a.maxLF) { const n = Math.min(effect.heal, a.maxLF - a.lf); a.lf += n; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} restores ${n} LF.` }); }
          if (effect.phiForce && a.pf < a.maxPF) { const n = Math.min(effect.phiForce, a.maxPF - a.pf); a.pf += n; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} restores ${n} ΦF.` }); }
          for (const u of hurtBeside) { const n = Math.min(effect.healAdjacentAllies, u.maxLF - u.lf); u.lf += n; log(s, { kind: "item", actor: a.id, target: u.id, text: `${u.name} shares the ${accountItem.name}: +${n} LF.` }); }
          if (effect.actionPoints) { a.tempo += effect.actionPoints; a.tempoCapacity += effect.actionPoints; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} restores ${effect.actionPoints} action points this turn.` }); }
          if (effect.refillGun && a.gun) { a.gun.shots = a.gun.cap; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} refills the ${a.gun.item} to ${a.gun.cap}.`, why: ["Spare magazine: used while a gun is worn, it also refills the magazine."] }); }   // Gun system GU2 (Decision 4 A)
          if (effect.observe) { s.surveyFlag = (s.surveyFlag || 0) + effect.observe; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} is ready to reveal one enemy technique; choose Observe next.` }); }
          if (effect.placeBarrier) { const b = effect.placeBarrier; s.barriers.push({ id: "b" + (++s.seq), owner: a.id, x: at[0], y: at[1], protection: b.protection, duration: b.duration, expiresAt: a.ownerTurns + b.duration, concept: "barrier" }); log(s, { kind: "item", actor: a.id, tiles: [at], text: `${accountItem.name} places a ${b.protection}-protection wall at (${at[0]},${at[1]}).` }); }
          if (effect.blockSightTiles) { const b = effect.blockSightTiles, tiles = []; for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++) if (dist(s, at[0], at[1], x, y) <= b.radius) { tiles.push([x,y]); s.barriers.push({ id: "b" + (++s.seq), owner: a.id, x, y, protection: 0, duration: b.duration, expiresAt: a.ownerTurns + b.duration, concept: "smoke", blocksSight: true }); } log(s, { kind: "item", actor: a.id, tiles, text: `${accountItem.name} releases sight-blocking smoke around (${at[0]},${at[1]}).` }); }
          if (effect.autoCorrectQuestion) { s.summonQuestionBoost += effect.autoCorrectQuestion; log(s, { kind: "item", actor: a.id, text: `${accountItem.name} guarantees your next summon question.` }); }
          hermitCharge(s, a, "eat");   // Eat Good: a consumed consumable
          Orders?.()?.onEat(s, a, item);   // Crossings K1: eating a dish an ally served is a deed (onEat skips previews)
          (s.usedItemsLog ||= []).push({ actor: a.id, item });
          return;
        }
        if (!wildRules || !pickupRules) return "Items are unavailable.";
        const wildKey = accountItem?.effect?.wild || item;
        const itemRange = wildRules.data.items[wildKey]?.range;
        if (itemRange == null) return `${accountItem?.name || pickupRules.sources?.[item]?.name || item}: no use in a fight.`;   // feathers are a crafting material (loop 1a222d1b1a1)
        if (!inside(s, at[0], at[1]) || dist(s, a.x, a.y, at[0], at[1]) > itemRange) return `Choose a tile within ${itemRange} spaces.`;
        const packratAp = (u, base) => { const pr = u?.perkMods?.ranks?.packrat || 0; return pr > 0 ? Math.min(base, Math.max(5, base - 2 * pr)) : base; };
        const spendError = spendTempo(s, a, packratAp(a, s.rules.actionCosts.utility), "Use item"); if (spendError) return spendError;
        a.inventory.splice(a.inventory.indexOf(item), 1);
        const result = wildRules.useItem(wildSnapshot(s), item, at); saveWildWorld(s, result.world);
        for (const ev of result.events) log(s, { kind: ev.kind, actor: a.id, tiles: ev.at ? [ev.at] : ev.tiles, text: ev.text || ev.kind });
        (s.usedItemsLog ||= []).push({ actor: a.id, item });
        checkOutcome(s);
      },
      catchFish(s, a, act) {   // dream fish (engine/conditions.js fishRound): from beside the water, or standing in it
        const R = s.rules.fish; if (!R) return "There are no fish in this battle.";
        const f = H.fishNear(s, a).find((x) => !act.at || (x.x === act.at[0] && x.y === act.at[1])); if (!f) return "Stand beside a fish in the water.";
        const ap = Math.round(R.catchAp * H.costMul(s, a));   // the charged price: a slimed unit pays x1.5, a held one x2 (loop#1a26cb88035)
        if (a.tempo < ap) return `Catching a fish takes ${ap} action points.`;
        const spend = spendTempo(s, a, R.catchAp, "Catch a fish"); if (spend) return spend;
        s.fish = s.fish.filter((x) => x.id !== f.id);
        const room = (a.inventory || []).length < (a.inventoryCapacity ?? 2);
        if (room && !act.eat) { (a.inventory ||= []).push("dreamFish"); log(s, { kind: "item", actor: a.id, tiles: [[f.x, f.y]], text: `${a.name} catches a dream fish (in the pack: eat it for +${R.ultCharge} ultimate charge).` }); }
        else { const before = a.ultimateCharge || 0; a.ultimateCharge = Math.min(s.rules.ultimateChargeMax, before + R.ultCharge);
          log(s, { kind: "item", actor: a.id, tiles: [[f.x, f.y]], text: `${a.name} catches a dream fish and eats it: +${a.ultimateCharge - before} ultimate charge.` }); }
      },
    };
    for (const type of Object.keys(family)) if (Object.prototype.hasOwnProperty.call(K.handlers, type)) throw new Error(`action type ${type} is installed twice (actions-items.js)`);
    Object.assign(K.handlers, family);
    // Qualifier cards QC2 (claude-qualifier-cards-spec, slice QC2): engine-only action cards for
    // playCard and useItem in drawer "act". Reference rows come from the built-in AI's candidates
    // (playCard also takes the Cards.aiPick action); extra rows are judged by preview. No handler
    // change, no menu change; ui.js is not touched.
    const judge = (s, act, extra, label, cost, help) => {
      const pv = (extra.preview || ((st, ac) => H.preview(st, ac)))(s, act);
      return { act, label, cost, off: !pv.ok, why: pv.ok ? "" : pv.error, help };
    };
    const refRows = (s, a, extra, type) => (extra.candidates ?? H.candidates(s, a.id))
      .filter((c) => c.type === type)
      .map((c) => { const { vowGain, ...act } = c; return act; });
    const cards = {
      playCard: { type: "playCard", drawer: "act", options(s, a, extra = {}) {
        if (!H.Cards) return [];
        const rows = [];
        const seen = new Set();
        const push = (act, label) => {
          const rowKey = `${act.card}:${act.target ? act.target.join(",") : "null"}`;
          if (seen.has(rowKey)) return;
          seen.add(rowKey);
          rows.push(judge(s, act, extra, label, 0, "Play a Battle Card from the hand. No AP, no ΦF."));
        };
        const pick = H.Cards.aiPick(s, a);
        if (pick && pick.act) {
          const picked = H.Cards.options(s, a.id).find((r) => r.index === pick.act.card);
          const name = picked ? picked.name : "a card";
          const at = pick.act.target;
          push(pick.act, at ? `Play ${name} → (${at[0]},${at[1]})` : `Play ${name}`);
        }
        for (const row of H.Cards.options(s, a.id)) {
          if (row.state !== "ready") continue;
          if (row.needsTarget) {
            for (const at of row.targets) push({ type: "playCard", actor: a.id, card: row.index, target: at }, `Play ${row.name} → (${at[0]},${at[1]})`);
          } else {
            push({ type: "playCard", actor: a.id, card: row.index, target: null }, `Play ${row.name}`);
          }
        }
        return rows;
      } },
      // Q2 Dig in Backpack: one row per item left in the account player's backpack, judged by preview (a refusal greys the row).
      digBackpack: { type: "digBackpack", drawer: "act", options(s, a, extra = {}) {
        if (a?.id !== "player") return [];
        return Object.entries(s.backpack?.[a.id] || {}).filter(([, n]) => n > 0).map(([item, n]) => judge(s, { type: "digBackpack", actor: a.id, item }, extra,
          `Dig out ${accountItems?.consumables?.[item]?.name || item} · ${n} left`, Math.round(s.rules.actionCosts.utility * (H.heldCostMul?.(s, a) || 1)), "Dig in Backpack: one item from the stash into a free pack slot; costs the rest of this turn's movement."));
      } },
      useItem: { type: "useItem", drawer: "act", options(s, a, extra = {}) {
        const rows = [];
        const seen = new Set();
        const itemName = (item) => accountItems?.consumables?.[item]?.name || accountItems?.masks?.[item]?.name || wildRules?.data?.items?.[item]?.name || pickupRules?.sources?.[item]?.name || item;
        const itemRange = (item) => {
          const effect = accountItems?.consumables?.[item]?.effect;
          if (effect && !effect.wild) return (effect.placeBarrier || effect.blockSightTiles || effect.observe) ? 4 : 0;
          return wildRules?.data?.items?.[effect?.wild || item]?.range ?? 0;
        };
        const itemCost = (item) => {
          const pr = a?.perkMods?.ranks?.packrat || 0;
          const packratAp = (base) => (pr > 0 ? Math.min(base, Math.max(5, base - 2 * pr)) : base);
          const effect = accountItems?.consumables?.[item]?.effect;
          if (effect && !effect.wild && !effect.hire) return Cooking()?.useCost(item, s.rules.actionCosts.utility, a) ?? packratAp(s.rules.actionCosts.utility);
          return packratAp(s.rules.actionCosts.utility);
        };
        const push = (act) => {
          const rowKey = `${act.item}:${act.target ? act.target.join(",") : "null"}`;
          if (seen.has(rowKey)) return;
          seen.add(rowKey);
          const at = act.target || [a.x, a.y];
          let label = `Use ${itemName(act.item)} → (${at[0]},${at[1]})`;
          if (accountItems?.masks?.[act.item]) label = `${a.status?.mask?.id === act.item ? "Take off" : "Don"} the ${itemName(act.item)}`;
          if (accountItems?.consumables?.[act.item]?.effect?.rejuvenate) {   // SN1b: the preview names the eligible thief (spec T8)
            const SH = typeof module === "object" && module.exports ? require("../mythic-plants/sammu.js") : globalThis.ConceptCombatSammu;
            const thief = SH?.thiefFor?.(s, a, { hasSight, C, Injury: H.Injury });
            if (thief) label += ` · ${thief.name} will take it within 3`;
          }
          rows.push(judge(s, act, extra, label, a.status?.mask?.id === act.item ? 0 : itemCost(act.item), "Use an inventory item."));
        };
        for (const act of refRows(s, a, extra, "useItem")) push(act);
        for (const item of [...(a.inventory || []), ...(a.masks || [])]) push({ type: "useItem", actor: a.id, item, target: [a.x, a.y] });
        for (const item of (a.inventory || [])) {
          if (itemRange(item) !== 4) continue;
          for (const u of Object.values(s.actors)) {
            if (u.defeated || u.id === a.id) continue;
            if (dist(s, a.x, a.y, u.x, u.y) <= 4) push({ type: "useItem", actor: a.id, item, target: [u.x, u.y] });
          }
        }
        return rows;
      } },
    };
    H.actionCards ||= {};
    for (const type of Object.keys(cards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-items.js)`);
    Object.assign(H.actionCards, cards);
  })();
});
