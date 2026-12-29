"use strict";
// Plant communion rules: pure and seeded. The engine owns state, costs and the log; this module answers
// "what is this plant as an ally", "may it be communed with now", and "what does the answer earn".
//
//   profile(type)                         → { type, name, common, form, hp, difficulty, need, phi, primary, secondary, aura } | null
//   observe(familiarity, invest, hiker)   → new familiarity for one plant
//   canCommune({ obj, familiarity, active, closed, ap, pf, less, dist }) → { ok, reason, profile }
//   pickQuestion(type, seed) / scoreAnswer(questionId, choice)
//   questionFor(obj, battleSeed)          → the plant's one question this battle, with its study note (`clue`)
//   makeAlly(obj, { owner, side })        → the ally's identity and stats (the engine adds its turn fields); a species `identity` override
//                                           (communion-data.js) supplies class, sprite, raw traits and insight key
//   soilAt(s, x, y)                      → "acidic" | "neutral" | "alkaline": the ground on that tile (R-20261228-106)
//   revertObject(ally)                    → the plant object it roots back into
//   promoteToTreeant(ally, concept)       → the ally risen as a Treeant (sprite, +LF, Bark ward; engine assigns it)
//   revertTreeant(ally)                   → the Treeant sunk back to its plant form (engine assigns it)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./communion-data.js"), require("./vegetation-data.js"), require("./terrain-data.js"));
  else root.ConceptCombatCommunion = factory(root.ConceptCombatCommunionData, root.ConceptCombatVegetation, root.ConceptCombatTerrain);
})(typeof self !== "undefined" ? self : this, function (D, V, T) {
  const R = D.rules;
  function hash(str) {
    let h = 2166136261;
    for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function profile(type) {
    const sp = V.species[type]; if (!sp) return null;
    const f = D.forms[sp.form]; if (!f) return null;
    const o = D.species[type] || {};
    if (o.field) return { type, common: sp.common, name: sp.common, form: sp.form, carnivorous: false, field: o.field, provisional: !!sp.provisional,   // a moss: ground, not a body
      difficulty: f.difficulty, need: f.difficulty, phi: R.phiBase + R.phiPerDifficulty * f.difficulty, aura: f.aura };
    const difficulty = Math.min(5, (o.difficulty ?? f.difficulty) + (sp.carnivorous ? R.carnivorousDifficultyAdd : 0));
    return { type, common: sp.common, name: o.name || `${sp.common} (communed)`, form: sp.form, carnivorous: !!sp.carnivorous, ...(sp.origin === "mythic" ? { mythic: true } : {}),
      hp: o.hp ?? f.hp, difficulty, need: difficulty, phi: R.phiBase + R.phiPerDifficulty * difficulty,
      primary: o.primary || f.primary, secondary: o.secondary || f.secondary, aura: o.aura || f.aura, ...(o.signature ? { signature: o.signature } : {}),
      ...(o.identity ? { identity: { ...o.identity, traits: (o.identity.traits || []).slice() } } : {}) };   // the species-profile override (Šammu nikitti SN1a)
  }

  // The soil under a tile (R-20261228-106; sources in docs/soil-ph.md): a kind of ground with its own soil (peat), then the map's, then neutral.
  function soilAt(s, x, y) {
    const arena = s?.arena || {};
    return T.terrain[arena.map?.[y]?.[x]]?.soilPh || arena.soilPh || "neutral";
  }

  // May this plant be studied and communed with at all? Everything but a moss, which waits for rules.bryophyte.released.
  const ready = (p) => !!p && (!p.field || !!R.bryophyte?.released);
  // What a right answer earns, in one sentence, for every menu that offers it.
  const promise = (p, hp = p.hp) => p.field ? `Answer its question and it spreads into living ground of up to ${R.bryophyte.seedTiles} tiles on your side. It is ground, not an ally, so you can still have a communed plant beside you.`
    : `Answer its question and it fights beside you as ${p.name} (${hp} LF). It is not fodder: if it dies, its body stays and Gaia thinks less of you.`;
  // What the question window says a right answer brings.
  const outcome = (p, hp = p.hp) => p.field ? `then spreads into living ground of up to ${R.bryophyte.seedTiles} tiles on your side`
    : `then steps out as ${p.name} (${hp} LF) and fights until its life runs out`;

  function observe(familiarity = 0, invest = R.observeStep, hiker = false) {
    const spend = Math.max(R.observeStep, Math.min(R.observeMax, Math.floor(invest / R.observeStep) * R.observeStep));
    // hiker: true for the hiker bonus, or a number for a combined bonus (hiker + field botany).
    return { familiarity: familiarity + spend / R.observeStep + (hiker === true ? R.hikerBonus : Number(hiker) || 0), spend };
  }

  // less: how much ΦF this fighter saves (engine communeDiscount). The refusal quotes the price they would really pay.
  function canCommune({ obj, familiarity = 0, active = 0, closed = false, ap = 0, pf = 0, less = 0, dist = 0 } = {}) {
    const p = obj && obj.kind === "plant" ? profile(obj.type) : null;
    const no = (reason) => ({ ok: false, reason, profile: p });
    if (!p) return no("Only a living plant can be communed with.");
    if (obj.hp <= 0) return no("That plant is gone.");
    if (obj.dead) return no(`The ${p.common} is dead. Nothing answers.`);
    if (!ready(p)) return no(`The ${p.common} does not answer yet.`);
    if (closed) return no(`The ${p.common} has closed to you for this battle.`);
    if (!p.field && active >= R.maxActive) return no("You are already communing with a plant. One at a time.");
    if (familiarity < p.need) return no(`Observe the ${p.common} first (${familiarity}/${p.need} familiarity).`);
    if (dist > R.range) return no("Stand beside the plant to commune with it.");
    if (ap < R.communeAp) return no(`Communing needs ${R.communeAp} action points.`);
    const phi = Math.max(0, p.phi - less);
    if (pf < phi) return no(`Communing with the ${p.common} needs ${phi} ΦF.`);
    return { ok: true, reason: null, profile: p };
  }

  function pool(type) {
    const sp = V.species[type] || {};
    const fits = (q) => !q.for || (q.for.species ? q.for.species === type : q.for.form ? q.for.form === sp.form : q.for.carnivorous ? !!sp.carnivorous : true);
    if (sp.origin === "mythic") return D.questions.filter((q) => q.for?.species === type);   // a plant of myth asks only its own question: no real botany quiz (Šammu nikitti SN1a)
    if (sp.form === "bryophyte") return D.questions.filter((q) => q.for && fits(q));   // a moss has no roots, wood or leaf pores to ask about
    const all = D.questions.filter(fits), narrow = all.filter((q) => q.for);
    return narrow.length ? narrow.concat(all.filter((q) => !q.for)) : all;
  }
  function pickQuestion(type, seed = 0) {
    const list = pool(type); if (!list.length) return null;
    const q = list[Math.floor(hash(`${seed}:commune:${type}`) * list.length)];
    return { id: q.id, prompt: q.prompt, choices: q.choices.slice(), answer: q.answer, explain: q.explain };
  }
  // Observe teaches (Mala, 2026-10-31): one question per plant per battle, the same for every asker (the engine, the AI
  // and the dialog), so the study note read on Observe is the question asked. The seed carries no round and no observer.
  function questionFor(obj, battleSeed = 0) {
    if (!obj) return null;
    const q = pickQuestion(obj.type, `${battleSeed}:pin:${obj.id}`);
    return q && { ...q, clue: D.questions.find((x) => x.id === q.id)?.clue || null };
  }
  function scoreAnswer(questionId, choice) {
    const q = D.questions.find((x) => x.id === questionId);
    if (!q) return { correct: false, explain: "No question." };
    return { correct: choice === q.answer, explain: q.explain, answer: q.answer, skipped: choice == null };
  }

  function makeAlly(obj, { owner = "player", side = "player" } = {}) {
    const p = profile(obj.type);
    const id = p.identity;   // the species-profile override (Šammu nikitti SN1a): its class, art and raw traits; ordinary plants have none
    return { id: `commune-${obj.id}`, name: p.name, side, controller: "ai", character: id?.character || `plant-${obj.type}`, sprite: id?.sprite || `commune-${obj.type}`,
      ...(id?.traits?.length ? { traits: id.traits.slice() } : {}), ...(id?.insight ? { insightKey: id.insight } : {}),
      primary: p.primary, secondary: p.secondary, maxLF: p.hp, lf: p.hp, x: obj.x, y: obj.y, learned: p.signature ? [p.signature] : [],
      communed: { type: obj.type, owner, aura: p.aura, object: { ...obj, status: { ...(obj.status || {}) } } } };
  }
  // The body a communed plant leaves where it fell: the plant it was, as terrain, and dead.
  function corpseObject(ally) {
    const { tower, ...o } = ally.communed.object;   // a drone tower dies with its anchor (TA4): the body must not carry one back, still firing
    return { ...o, x: ally.x, y: ally.y, hp: Math.max(1, o.hp || 1), status: {}, trait: null, dead: true, corpseOf: ally.id };
  }

  // Treeant: the poured aura becomes a big body. Pure: returns the risen ally; the engine assigns it.
  function promoteToTreeant(ally, concept) {
    const T = R.treeant;
    const own = (R.treeantSprites || {})[ally.communed?.type];   // per-type art when cut, shared treant otherwise
    return { ...ally, sprite: own || T.sprite, maxLF: ally.maxLF + T.lfAdd, lf: ally.lf + T.lfAdd,
      status: { ...(ally.status || {}), ward: { label: "Bark ward", owner: ally.communed.owner, protection: T.wardProtection, expiresAt: (ally.ownerTurns || 0) + T.wardTurns } },
      treeant: { concept, lfAdd: T.lfAdd, sprite: ally.sprite } };
  }
  // The dream closed: the Treeant sinks back to the plant form it rose from. The Bark ward stays until it expires.
  function revertTreeant(ally) {
    const t = ally.treeant; if (!t) return ally;
    return { ...ally, sprite: t.sprite || ally.sprite, maxLF: Math.max(1, ally.maxLF - t.lfAdd),
      lf: Math.min(ally.lf, Math.max(1, ally.maxLF - t.lfAdd)), treeant: null };
  }

  // ── Ingredient totems (spec claude-ingredient-totems-spec T1). Pure: the engine owns state, costs and the log.
  const IG = D.ingredients || { rules: {}, totems: {} };
  const traitIds = (unit) => (unit?.traits || []).map((t) => (typeof t === "string" ? t : t?.id));
  const totemOf = (item) => IG.totems[item] || null;
  const canWakeIngredients = (unit) => traitIds(unit).some((t) => IG.rules.traits.includes(t));
  //   canCommuneIngredient({ unit, item, ap, pf, usedThisTurn, dist }) → { ok, reason, totem }
  function canCommuneIngredient({ unit, item, ap = 0, pf = 0, usedThisTurn = false, dist = 0 }) {
    const totem = totemOf(item); if (!totem) return { ok: false, reason: "That ingredient does not wake." };
    if (!canWakeIngredients(unit)) return { ok: false, reason: "Only an Animist, or a cook who has watched it done, can wake an ingredient." };
    if (usedThisTurn) return { ok: false, reason: "One ingredient a turn." };
    if (dist > IG.rules.pickupRange) return { ok: false, reason: "Stand beside the ingredient to wake it." };
    if (ap < IG.rules.communeAp) return { ok: false, reason: `Needs ${IG.rules.communeAp} AP.` };
    if (pf < IG.rules.phi) return { ok: false, reason: `Needs ${IG.rules.phi} ΦF.` };
    return { ok: true, totem };
  }
  // T2: the first standing ally host within the radius whose totem has `key` (move, hitLess, longLife). Two totems of one kind never stack.
  //   totemAura(s, unit, key, dist) → { host, totem, def } | null
  function totemAura(s, unit, key, dist) {
    if (!unit || unit.defeated) return null;
    for (const h of Object.values(s.actors || {})) {
      const t = h.totem; if (!t || h.defeated || h.side !== unit.side) continue;
      const def = IG.totems[t.kind]; if (!def?.[key]) continue;
      if (dist(s, h.x, h.y, unit.x, unit.y) <= IG.rules.radius) return { host: h, totem: t, def };
    }
    return null;
  }
  // T2 AI (spec section 6): what waking `item` is worth to unit `a` right now, in LF-equivalents over the totem's life, from need only:
  // a hurt ally (Bok Choy), low ΦF (Shiitake), a cleansable condition (Tofu), an ally under a quarter LF (Noodle), a far foe (Shrimp),
  // two or more foes pressing (Napa). 0 when nothing needs it. h = { dist, isCook, reach } (reach: tiles this unit closes in a turn).
  // A wake puts the host's standing totem back to sleep, so it is worth only what it adds (Fathom AD batch 6: the AI re-woke over its own
  // totem every turn): the same totem already standing answers that need, 0; a different one is worth its value less what the standing
  // totem would still give over the turns it has left.
  function wakeValue(s, a, item, h) {
    const def = totemOf(item), A = IG.rules.ai, cur = a?.totem; if (!def || !a || !A) return 0;
    if (cur && cur.kind === item) return 0;
    const cook = !!h.isCook?.(a), full = cook ? IG.rules.cookTurns : IG.rules.turns;
    const v = totemWorth(s, a, def, full, h), kept = cur && totemOf(cur.kind) ? totemWorth(s, a, totemOf(cur.kind), cur.turnsLeft, h) : 0;
    return Math.max(0, v - kept) * (cook ? A.cookMul : 1);
  }
  function totemWorth(s, a, def, turns, h) {
    const A = IG.rules.ai;
    const live = (u) => u && !u.defeated && !u.notArrived;
    const near = Object.values(s.actors || {}).filter((u) => live(u) && u.side === a.side && h.dist(s, a.x, a.y, u.x, u.y) <= IG.rules.radius);
    const foes = Object.values(s.actors || {}).filter((u) => live(u) && u.side !== a.side && u.side !== "bystander" && u.side !== "civilian");
    let v = 0;
    if (def.heal) v = near.reduce((n, u) => n + Math.min(def.heal * turns, Math.max(0, (u.maxLF || 0) - (u.lf || 0))), 0);
    else if (def.phi) v = near.reduce((n, u) => n + Math.min(def.phi * turns, Math.max(0, (u.maxPF || 0) - (u.pf || 0))), 0) * A.phiWorth;
    else if (def.cleanse) v = near.filter((u) => IG.rules.tofuCleanses.some((k) => u.status?.[k])).length * A.cleanseWorth;
    else if (def.longLife) v = near.some((u) => (u.lf || 0) <= (u.maxLF || 1) * A.lowLf) ? A.saveWorth : 0;
    else if (def.move) { const d = foes.length ? Math.min(...foes.map((f) => h.dist(s, a.x, a.y, f.x, f.y))) : 0; v = d > (h.reach?.(a) ?? 4) + A.farGap ? A.chaseWorth * near.length : 0; }
    else if (def.hitLess) { const n = foes.filter((f) => h.dist(s, a.x, a.y, f.x, f.y) <= A.pressRange).length; v = n >= A.pressFoes ? def.hitLess * n * turns : 0; }
    return v;
  }
  // The player learned Kitchen Animism this battle: write it to the account's self traits once (the Animist grant's shape, account/loot.js).
  function settleKitchen(account, learned, traitDef) {
    if (!learned || !account || (account.self?.traits || []).some((t) => (t?.id || t) === IG.rules.learnedTrait)) return account;
    const T = traitDef || { name: "Kitchen Animism", text: "" };
    return { ...account, self: { ...(account.self || {}), traits: [...(account.self?.traits || []), { id: IG.rules.learnedTrait, name: T.name, kind: "trait", depth: 1, category: "psychology", text: T.text, apparent: true, known: true }] } };
  }

  return { rules: R, data: D, profile, soilAt, ready, promise, outcome, observe, canCommune, ingredients: IG, totemOf, canWakeIngredients, canCommuneIngredient, settleKitchen, totemAura, wakeValue, pickQuestion, questionFor, scoreAnswer, makeAlly, corpseObject, promoteToTreeant, revertTreeant };
});
