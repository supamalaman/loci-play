"use strict";
// Actions, the items family: digGround, takeFromCart, dropItem, digBackpack, cook, playCard, showHand, useItem, catchFish.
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
    // ── Dig (TD2, claude-treasure-dig-spec; R-20261205-67). Not "Dig in Backpack" (digBackpack below): this one turns over the ground. Anyone can,
    // on their own tile or one beside them they can see, once a tile a battle (Second Shovelful: one retry of your own miss). s.dugTiles: which tiles are turned over, by whom, and whether it missed. s.caches: buried things a
    // Treasure Hunter's Survey spoke of ({ at, side, truth, proved }), which last until they are settled or dug up. They are not s.rumors: those
    // fade in two rounds and other techniques read them. The numbers are rules.dig in content.js.
    // Marine Chemist MC2: a thrown item. Everyone on the tile and the four beside it, either side and wild creatures too; the ground is left alone.
    function blast(s, a, item, b, [x, y]) {
      const tiles = [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([tx, ty]) => inside(s, tx, ty) && !tileAt(s, tx, ty).blocksMove);
      const caught = [...new Set(tiles.map(([tx, ty]) => H.unitAt(s, tx, ty)).filter((u) => u && !u.defeated && !u.status?.buried))];
      log(s, { kind: "item", actor: a.id, tiles, text: `${a.name} throws the ${item.name.toLowerCase()} at (${x},${y})${caught.length ? "" : ": nobody is caught"}.` });
      for (const u of caught) if (!u.defeated) H.hit(s, a, u, null, b.potency, [`${item.name}: ${b.potency} to everyone in the burst.`], { label: item.name, damageType: b.damageType });
    }
    const R = (s) => s.rules.dig, SHOVEL = "diggersShovel";
    const isHunter = (u) => u?.character === "treasure_hunter", at2 = (q, x, y) => q[0] === x && q[1] === y;
    // A rumor belongs to the side that heard it. A cache Verify has proved was said aloud, so it is there for whoever digs next.
    const cacheAt = (s, side, x, y) => { const here = (s.caches || []).filter((c) => at2(c.at, x, y)); return here.find((c) => c.proved) || here.find((c) => c.side === side); };
    function digCost(s, a) {   // a shovel worn in the tool slot, brought along, or picked up here
      const carried = (a.inventory || []).includes(SHOVEL) ? accountItems?.equipment?.[SHOVEL]?.passive?.digAp : null;
      return Math.min(R(s).ap, ...[a.passives?.digAp, carried].filter((n) => n > 0));
    }
    function digOdds(s, a, x, y) {
      const D = R(s), c = cacheAt(s, a.side, x, y);
      if (c?.proved) return 1;
      return Math.min(D.cap, (isHunter(a) ? D.hunter : D.base) + (s.placeSeen?.[a.side] || c ? D.observed : 0));
    }
    // A bead can only hold an ordinary wild creature native to this map.
    // Use the same habitat rows as natural arrivals. A scripted call or a wave
    // alone does not establish a habitat, and the Sasquatch has its own story.
    function nativeBead(s, digKey) {
      const biome = s.arena.archetype || s.arena.biome;
      if (!biome) return null;
      const pool = Object.entries(wildRules?.data?.monsters || {}).filter(([kind, m]) =>
        m.form === "unit" && m.lf > 0 && !m.boss && m.ready !== false && !["sasquatch", "gaia", "dream"].includes(kind)
        && m.appear?.some(rule => rule.biomes?.includes(biome)));
      if (!pool.length) return null;
      const [kind, m] = pool[Math.floor(H.seededChance(`${s.seed}:dig-bead:${digKey}`) * pool.length)];
      return { kind, name: m.name, maxLF: m.lf };
    }
    // R-20261225-91. One draw after success. A spent share, or one with
    // nothing eligible, falls back to the original table without a reroll.
    // Keep these off the ground and out of the carried pack: only a real
    // player's battle receipt can turn these records into saved finds.
    const earnsFind = (s, a) => !s.temporaryDigFinds && !s.testBattle && !s.devPlayground && !s.focusedDreamTest
      && a.id === "player" && a.side === "player";
    function keepFind(s, a, k, at, pct, seedKey = k) {
      const D = R(s), r = H.seededChance(`${s.seed}:dig-special:${seedKey}`);
      const kept = s.digFinds?.[a.id];
      let bead, rare;
      if (r < D.beadShare) {
        if (!kept?.bead) bead = nativeBead(s, seedKey);
      } else if (r < D.beadShare + D.rareShare && !kept?.rare && Object.keys(D.rareItems || {}).length) {
        rare = pickupRules.weighted(H.seededChance(`${s.seed}:dig-rare:${seedKey}`), D.rareItems);
      }
      const name = bead ? `a bead holding ${bead.name}` : accountItems?.consumables?.[rare]?.name;
      if (!name) return false;
      // The Heart Court can change sides before settlement, or even between
      // finds. Record whose dig it was separately for each kind of reward.
      const slot = bead ? "bead" : "rare";
      const earned = { ...kept?.earned, [slot]: earnsFind(s, a) };
      (s.digFinds ||= {})[a.id] = { ...kept, [slot]: bead || rare, earned };
      log(s, { kind: "dig", actor: a.id, tiles: [at], ...(bead ? { bead: bead.kind } : { rare }),
        text: `${a.name} digs at (${k}) and keeps ${name}${earned[slot] ? " after battle" : " for this battle"}.`, why: [pct, "Each digger can keep one bead and one treasure per battle."] });
      return true;
    }
    const closed = (s, x, y) => {   // ground nobody can dig, whoever asks
      const t = tileAt(s, x, y), o = (s.arena.objects || []).find((q) => q.x === x && q.y === y && q.hp !== 0);
      return t.blocksMove || H.waterAt(s, x, y) || (t.tags || []).some((g) => ["water", "bridge", "structure", "floe", "ice"].includes(g)) || !!barrierAt(s, x, y) || (!!o && (o.blocksMove || o.form !== "groundcover"));
    };
    // R-20261225-130: a hard floor (paving, metal, a stair, a wall top, bare stone) can't be dug. Soil over it can, and so can rubble. Land only:
    // the astral realm, the sunken ruins and a drift-ice bank (snow) are drawn with the paving tile, but nobody built them.
    const hardFloor = (s, x, y) => { if (s.arena.archetype === "floe" || ["pocket", "deep"].includes(H.astralRegionOf?.(s, x, y))) return false; const tags = tileAt(s, x, y).tags || []; return tags.includes("hard") && !tags.includes("soil") && !tags.includes("rubble"); };
    const HARD_FLOOR = "The floor here is too hard to dig. Try soil, sand, snow or rubble.";
    const holdsRetry = (s, a) => (a.perkMods?.ranks?.secondShovelful || 0) >= 1 && !s.digRetries?.[a.id];
    const digLimit = (s, a) => `Each tile can be dug once.${holdsRetry(s, a) ? " Second Shovelful can retry one miss." : ""}`;   // the words on the menu row and the Dig panel
    function canRetryDig(s, a, k) {
      const prev = s.dugTiles?.[k];
      return holdsRetry(s, a) && !!prev && typeof prev === "object" && prev.by === a.id && prev.miss === true;
    }
    function digNo(s, a, at) {
      if (!R(s) || !pickupRules) return "There is nothing to dig for here.";
      if (!Array.isArray(at) || at.length !== 2 || !inside(s, at[0], at[1])) return "Choose a tile to dig.";
      const [x, y] = at, on = actorAt(s, x, y);
      if (dist(s, a.x, a.y, x, y) > 1 || !hasSight(s, a.x, a.y, x, y)) return "Dig where you stand, or on a tile beside you that you can see.";
      if ((s.site?.tiles || []).some((q) => at2(q, x, y))) return "This is a dig site. Document it; its layers aren't to be dug by chance.";
      if (closed(s, x, y)) return "There is no open ground to dig here.";
      if (hardFloor(s, x, y)) return HARD_FLOOR;
      if (on && on.id !== a.id) return "Someone is standing there.";   // no name: they may be hidden
      if (s.dugTiles?.[`${x},${y}`] && !canRetryDig(s, a, `${x},${y}`)) return "This ground has already been dug.";
      if ((s.arena.pickups || []).some((q) => q.x === x && q.y === y)) return "Something is already lying there. Pick it up first.";
      return null;
    }
    H.Dig = {
      whyNone: (s, a) => hardFloor(s, a.x, a.y) ? HARD_FLOOR : "There is no fresh ground to dig here.",   // the greyed Dig button, when no tile in reach can be dug
      cost: digCost, odds: digOdds, refusal: digNo, limit: digLimit, earnsFind,
      tiles: (s, a) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dx, dy]) => [a.x + dx, a.y + dy]).filter((at) => !digNo(s, a, at)),
      // His Survey also reads the ground (engine/resolve.js): one cache on open ground within reach, as uncertain as any rumor, while his side has none unsettled.
      surveyCache(s, a) {
        const F = C.concepts.discovery.finds;
        if (s.preview || !R(s) || !isHunter(a) || (s.caches || []).some((c) => c.side === a.side && !c.proved)) return false;
        const site = new Set((s.site?.tiles || []).map((q) => q.join(","))), open = [];
        for (let y = 0; y < s.arena.h; y++) for (let x = 0; x < s.arena.w; x++)
          if (dist(s, a.x, a.y, x, y) <= F.surveyRange && !at2([a.x, a.y], x, y) && !closed(s, x, y) && !hardFloor(s, x, y) && !actorAt(s, x, y) && !site.has(`${x},${y}`) && !s.dugTiles?.[`${x},${y}`]
            && !cacheAt(s, a.side, x, y) && !(s.arena.pickups || []).some((q) => q.x === x && q.y === y)) open.push([x, y]);
        if (!open.length) return false;
        const tag = `${s.seed}:cache:${a.id}:${s.round}:${Object.keys(s.dugTiles || {}).length}`, at = open[Math.floor(H.seededChance(`${tag}:tile`) * open.length)];
        (s.caches ||= []).push({ at, side: a.side, truth: H.seededChance(tag) >= F.rumorFalse, proved: false });
        log(s, { kind: "rumor", actor: a.id, tiles: [at], text: `${a.name}'s compass dips at (${at.join(",")}): something is buried here.`,
          why: [`${Math.round(F.rumorFalse * 100)}% of rumors point at nothing. Digging there is likelier to find something; Verify settles it, and a true cache is certain.`] });
        return true;
      },
      verifyCache(s, a, x, y) {
        const c = cacheAt(s, a.side, x, y); if (!c || c.proved) return false;
        if (c.truth) c.proved = true; else s.caches = s.caches.filter((q) => q !== c);
        log(s, { kind: "verify", actor: a.id, tiles: [[x, y]], text: c.truth ? `${a.name} verifies (${x},${y}): true, a cache is buried here. The next Dig there finds it.` : `${a.name} verifies (${x},${y}): a dead end. Nothing is buried here.` });
        return true;
      },
      // R-20261205-71: a seeded share of Treasure Hunters bring one, never over a tool the player chose or a scenario gave him.
      spawnShovel(s, a, ch, opts, passives) {
        const D = R(s), tool = (id) => accountItems?.equipment?.[id]?.slot === "tool";
        if (!D || a.character !== "treasure_hunter" || a.tool || ch.tool || passives.digAp || !accountItems?.equipment?.[SHOVEL]) return;
        if (a.id === "player" && (opts.equippedGear || []).some(tool)) return;
        if (H.seededChance(`${s.seed}:shovel:${a.id}`) < D.shovelSpawn) passives.digAp = accountItems.equipment[SHOVEL].passive.digAp;
      },
    };
    const family = {
      digGround(s, a, act) {
        const no = digNo(s, a, act.at); if (no) return no;
        const [x, y] = act.at, k = `${x},${y}`, retrying = !!(s.dugTiles?.[k] && canRetryDig(s, a, k));
        const drawKey = retrying ? `${k}:retry` : k;
        const odds = digOdds(s, a, x, y), c = cacheAt(s, a.side, x, y);
        const spend = spendTempo(s, a, digCost(s, a), "Dig"); if (spend) return spend;
        if (s.preview) return;   // a preview says what it costs, never what is down there
        if (retrying) (s.digRetries ||= {})[a.id] = true;
        if (s.caches) s.caches = s.caches.filter((q) => !at2(q.at, x, y));   // the ground is open: whoever spoke of a cache here, it is settled
        const pct = `${Math.round(odds * 100)}% to find something.`;
        if (H.seededChance(`${s.seed}:dig:${drawKey}`) >= odds) {
          (s.dugTiles ||= {})[k] = { by: a.id, miss: true };
          log(s, { kind: "dig", actor: a.id, tiles: [[x, y]], text: `${a.name} digs at (${k}). Nothing but dirt.`, why: [pct] });
          return;
        }
        (s.dugTiles ||= {})[k] = { by: a.id, miss: false };
        if (keepFind(s, a, k, [x, y], pct, drawKey)) return;
        const D = R(s), pool = c?.proved ? D.cache : (s.arena.archetype && pickupRules?.digPool?.(s.arena.archetype)) || D.general;
        const item = pickupRules.weighted(H.seededChance(`${s.seed}:dig-find:${drawKey}`), pool), n = Math.max(0, ...(s.arena.pickups || []).map((q) => +String(q.id).slice(1) || 0)) + 1;
        s.arena = { ...s.arena, pickups: [...(s.arena.pickups || []), { id: `i${n}`, item, x, y, dugBy: a.id }] };
        const name = pickupRules.sources?.[item]?.name || accountItems?.consumables?.[item]?.name || item;
        log(s, { kind: "dig", actor: a.id, item, tiles: [[x, y]], text: `${a.name} digs at (${k}) and turns up ${name}.`, why: [pct, "It lies where it was dug. Anyone can take it."] });
        if (a.x === x && a.y === y && !H.States?.relicClaim?.(s, a)) H.syncPickup(s, a);   // dug from under their own feet: they are already standing on it
      },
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
        const USABLE = new Set(["hire", "heal", "phiForce", "healAdjacentAllies", "actionPoints", "observe", "placeBarrier", "blockSightTiles", "ultCharge", "autoCorrectQuestion", "blast", "sample"]);   // effect keys this handler applies; S4/S5 extend it as they wire theirs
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
          const range = effect.blast ? effect.blast.range : effect.sample ? 1 : effect.placeBarrier || effect.blockSightTiles || effect.observe ? 4 : 0;
          if (!inside(s, at[0], at[1]) || dist(s, a.x, a.y, at[0], at[1]) > range) return `Choose a tile within ${range} spaces.`;
          if (effect.blast && !hasSight(s, a.x, a.y, at[0], at[1])) return `You need to see where the ${accountItem.name.toLowerCase()} lands.`;
          const sample = effect.sample ? H.sampleAt(s, a, at, effect.sample) : null;   // Marine Chemist MC2: actions-observe.js
          if (sample?.error) return sample.error;
          const hurtBeside = effect.healAdjacentAllies ? Object.values(s.actors).filter((u) => u.id !== a.id && u.side === a.side && !u.defeated && !u.notArrived && !u.status?.buried && u.lf < u.maxLF && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= 1) : [];
          const lfFull = effect.heal && a.lf >= a.maxLF, pfFull = effect.phiForce && a.pf >= a.maxPF;
          const buff = accountItem.buff;
          const otherBenefit = buff && (buff.kind !== "clear" || a.status.poison);
          const kitchen = Cooking(), useAp = kitchen?.useCost(item, s.rules.actionCosts.utility, a) ?? s.rules.actionCosts.utility;
          if (lfFull && !otherBenefit && !hurtBeside.length && (!effect.phiForce || pfFull)) {
            if (!effect.actionPoints || kitchen?.prepOf(item) !== "dish") return "Life Force is already full.";
            // Only a net AP gain still helps. Match spendTempo's rounding, then let it charge the base price once.
            if (effect.actionPoints <= Math.round(useAp * H.costMul(s, a))) return "It gives no more action points than it costs to eat.";
          }
          if (pfFull && !otherBenefit && !effect.heal) return "ΦF is already full.";
          if (effect.ultCharge && (a.ultimateCharge || 0) >= s.rules.ultimateChargeMax) return "Your ultimate charge is already full.";
          if (effect.placeBarrier && (actorAt(s, at[0], at[1]) || barrierAt(s, at[0], at[1]) || tileAt(s, at[0], at[1]).blocksMove)) return `Choose an empty floor tile for the ${accountItem.name.toLowerCase()}.`;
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
          if (sample) { const no = sample.take(); if (typeof no === "string") return no; }
          if (effect.blast) blast(s, a, accountItem, effect.blast, at);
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
          if (effect && !effect.wild) return effect.blast ? effect.blast.range : effect.sample ? 1 : (effect.placeBarrier || effect.blockSightTiles || effect.observe) ? 4 : 0;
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
          const reach = itemRange(item), aimed = accountItems?.consumables?.[item]?.effect || {};
          if (reach !== 4 && !aimed.blast && !aimed.sample) continue;
          for (const u of Object.values(s.actors)) {
            if (u.defeated || u.id === a.id) continue;
            if (dist(s, a.x, a.y, u.x, u.y) <= reach) push({ type: "useItem", actor: a.id, item, target: [u.x, u.y] });
          }
        }
        return rows;
      } },
      digGround: { type: "digGround", drawer: "act", options(s, a, extra = {}) {   // TD2: one row a tile, each with its own odds
        if (!R(s)) return [];
        const cost = Math.round(digCost(s, a) * (H.costMul?.(s, a) || 1));
        return H.Dig.tiles(s, a).map((at) => judge(s, { type: "digGround", actor: a.id, at }, extra,
          `Dig ${at2(at, a.x, a.y) ? "here" : `at (${at.join(",")})`} · ${Math.round(digOdds(s, a, at[0], at[1]) * 100)}% · ${cost} AP`, cost, "Turn over the ground, once a tile. Anyone can take a find left on the ground. Each digger can keep one bead and one treasure."));
      } },
    };
    H.actionCards ||= {};
    for (const type of Object.keys(cards)) if (Object.prototype.hasOwnProperty.call(H.actionCards, type)) throw new Error(`action card ${type} is installed twice (actions-items.js)`);
    Object.assign(H.actionCards, cards);
  })();
});
