"use strict";
// Cultural legacy, wired (Mala, 2026-10-20: "lets wire everything in"; Muse's legacy.js + technique-parts.js). The glue
// between a battle and the account's legacy: what a battle showed (report), which traditions it performed (settle), what
// the next battle carries (carry), and the parts and scribed techniques the Magistrate's Codex works with. Pure.
//
//   legacy (account.legacy) = { ledger, journal, memory, parts: [part], scribed: [def], practice: {techId: n} }
//   report(s, heroId)                → { uses, sequences, witnesses, successionClaim }
//   settle(legacy, s, ctx)           → { legacy, lines, offers }   battle end: invoke, decay, notes, founding offers
//   found(legacy, offer, ctx)        → { ok, legacy, tradition }   the reward screen's button (the caller spends Inspiration)
//   carry(legacy)                    → { bonuses, memory, scribed, battle }   into E.create({ legacy })
//   partsOf(id, C)                   → parts | null   (boss moves: { ..., boss: true, minStrength: 6 })
//   disassemble / assemble / memorizeStudy / buyBook / donate / revive: the Codex screen's verbs
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./legacy.js"), require("./technique-parts.js"), require("../bosses/boss-data.js"), require("./desk-margin.js"));
  else root.ConceptCombatLegacyBattle = factory(root.ConceptCombatLegacy, root.ConceptCombatTechniqueParts, root.ConceptCombatBossData, root.ConceptCombatDeskMargin);
})(typeof self !== "undefined" ? self : this, function (L, TP, BD, DM) {
  const MEMORIZE_AT = 2;          // practice to memorize: a finished study is 1, a book +1, every 3 more notes +1
  const BOSS_STRENGTH = 6;        // boss arts scribe only with a legendary tradition (6+; Mala, 2026-10-20)
  const BOOK_PRICE = { drill: 30, restricted: 60, sealed: 120 };
  // Riders a scribed technique can carry today (the rest of the vocabulary is descriptive until the engine grows them).
  const RIDERS = { knockback: { knockback: 1 }, "spread:radius": { area: { shape: "radius", radius: 1 } }, "spread:line": { area: { shape: "line", length: 3 } } };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  function fresh(legacy) {
    const l = legacy && typeof legacy === "object" ? clone(legacy) : {};
    l.ledger ||= L.createLedger(); l.journal ||= L.createJournal(); l.memory ||= L.createMemory();
    l.parts ||= []; l.scribed ||= []; l.practice ||= {}; l.findingNotebook ||= []; l.transcribedAt ||= {};
    l.valenceBonus ||= {};   // TR1: Camp Share Tradition bumps (+1 per teach)
    for (const d of l.scribed) { d.margin ??= []; d.rev ??= 0; d.amendedAt ??= null; }   // C0a1: lazy def defaults (margin is a list, SCRIBING_DESK.md margin (array); no fragments until B3); existing values, 0 included, stay
    for (const t of l.ledger.traditions || []) t.sharedWith ??= [];   // TR1: lazy sharedWith default
    return l;
  }

  // What the hero's battle showed: techniques that landed, two-technique turns, who saw it, a boss form learned.
  // TR1: act/non-damage counts toward uses; ritual+follow-up recipes; solo self:magistrate witness.
  function report(s, heroId = "player", { successionClaim = null } = {}) {
    const hero = s.actors?.[heroId]; const uses = {}, seq = {}, ritualPairs = {};
    let lastTurn = null, prev = null, pendingRitual = null;
    const log = s.log || [];
    const actRound = (ability, round) => log.some((a) => a.kind === "act" && a.actor === heroId && a.ability === ability && (a.round ?? "") === (round ?? ""));
    for (const e of log) {
      // A damaging cast writes an act and a damage line. Count the act; count damage only when that cast has no act.
      if (e.kind === "damage" && e.actor === heroId && e.ability && e.ability !== "strike" && (e.amount || 0) > 0 && !actRound(e.ability, e.round)) uses[e.ability] = (uses[e.ability] || 0) + 1;
      if (e.kind === "act" && e.actor === heroId && e.ability && e.ability !== "strike") {
        uses[e.ability] = (uses[e.ability] || 0) + 1;   // TR1: wards, heals, buffs found Traditions
        const turn = `${e.round}:${e.turn}`;
        if (turn === lastTurn && prev && prev !== e.ability) { const k = `${prev}>${e.ability}`; seq[k] = (seq[k] || 0) + 1; }
        lastTurn = turn; prev = e.ability;
      }
      // Ritual-woven recipes: riteComplete/ritual/dreamSpace, then a signature technique within 1 turn.
      if (e.actor === heroId && (e.kind === "riteComplete" || e.kind === "ritual" || e.kind === "dreamSpace")) {
        pendingRitual = { rite: e.rite || e.kind, round: e.round ?? 0 };
      } else if (pendingRitual && e.actor === heroId && e.ability && e.ability !== "strike"
        && (e.kind === "damage" || e.kind === "act")
        && (e.round == null || e.round === pendingRitual.round || e.round === pendingRitual.round + 1)) {
        const key = `${pendingRitual.rite}>${e.ability}`;
        ritualPairs[key] = (ritualPairs[key] || 0) + 1;
        pendingRitual = null;
      }
    }
    let witnesses = Object.values(s.actors || {}).filter((u) => u.id !== heroId && hero && u.side === hero.side && !u.defeated && !u.escaped && !u.notArrived).map((u) => u.id);
    if (!witnesses.length) {
      const maxUses = Object.values(uses).reduce((m, n) => Math.max(m, n), 0);
      const keptVow = (s.vowsKept || []).some((k) => k.actor === heroId)
        || (hero?.vows || []).some((v) => v && !v.broken);
      if (keptVow || maxUses >= 4) witnesses = ["self:magistrate"];   // TR1 solo founding
    }
    const rituals = Object.entries(ritualPairs).map(([key, times]) => {
      const i = key.indexOf(">"); return { ritual: key.slice(0, i), followUp: key.slice(i + 1), times };
    });
    return { uses, sequences: Object.entries(seq).map(([key, wins]) => ({ key, wins })), rituals, witnesses, successionClaim };
  }

  const samePattern = (a, b) => JSON.stringify({ technique: a.technique, sequence: a.sequence, lineOf: a.lineOf, ritual: a.ritual, followUp: a.followUp })
    === JSON.stringify({ technique: b.technique, sequence: b.sequence, lineOf: b.lineOf, ritual: b.ritual, followUp: b.followUp });
  function performed(t, rep) {
    const p = t.pattern || {};
    if (p.technique) return (rep.uses[p.technique] || 0) > 0;
    if (p.sequence) return rep.sequences.some((x) => x.key === p.sequence);
    if (p.ritual && p.followUp) return (rep.rituals || []).some((r) => r.ritual === p.ritual && r.followUp === p.followUp);
    if (p.lineOf) return rep.successionClaim === p.lineOf;
    return false;
  }

  // Battle end. ctx: { battle, hero, heroName, successionClaim, real }.
  function settle(legacy, s, ctx = {}) {
    const l = fresh(legacy), lines = [], battle = ctx.battle || `b${s.seed}`;
    const rep = report(s, ctx.hero || "player", { successionClaim: ctx.successionClaim || null });
    for (const t of l.ledger.traditions) if (performed(t, rep)) {
      const before = t.strength; L.invokeTradition(l.ledger, t.id, { battle, by: ctx.hero || "player", success: true });
      if (t.strength > before) lines.push(`${t.name} grows (${L.traditionBonus(t).tier}, ${t.strength}).`);
    }
    L.endBattle(l.ledger, battle);
    for(const n of s.findingNotes||[])if(!l.findingNotebook.some(f=>f.id===n.id&&f.battle===battle)) {
      l.findingNotebook.push({...clone(n),battle});
      lines.push(`Field note preserved: ${n.text}`);
    }
    for (const n of s.journalNotes || []) {
      const r = L.addNote(l.journal, n.technique, n.quality || 1);
      if (r.complete) { l.practice[n.technique] = Math.max(l.practice[n.technique] || 0, r.practice); }
      lines.push(r.complete ? `Journal: your study of ${n.name || n.technique} is complete.` : `Journal: a note on ${n.name || n.technique} (${r.notes}/${L.JOURNAL_NOTES}).`);
    }
    const offers = L.foundingOpportunities(rep).filter((o) => !l.ledger.traditions.some((t) => samePattern(t.pattern, o.pattern)))
      .map((o) => ({ ...o, name: nameFor(o, ctx.heroName || "you", ctx.C) }));
    return { legacy: l, lines, offers };
  }
  function nameFor(o, founder, C) {
    const n = (id) => C?.abilities?.[id]?.name || id;
    if (o.kind === "technique") return `The ${n(o.pattern.technique)} of ${founder}`;
    if (o.kind === "sequence") { const [a, b] = o.pattern.sequence.split(">"); return `${founder}'s Answer: ${n(a)}, then ${n(b)}`; }
    if (o.kind === "ritualTradition") return `The ${o.pattern.ritual} of ${n(o.pattern.followUp)}`;
    return `The Line of ${o.pattern.lineOf}`;
  }
  function found(legacy, offer, ctx = {}) {
    const l = fresh(legacy);
    const r = L.foundTradition(l.ledger, offer, { name: offer.name, founder: ctx.heroName || "you", battle: ctx.battle || null });
    if (r.ok) r.tradition.sharedWith ??= [];
    return r.ok ? { ok: true, legacy: l, tradition: r.tradition } : { ok: false, error: r.error, legacy: l };
  }

  // TR1: teach an Established+ Tradition to a companion at Camp (feature-guarded by the camp UI).
  function shareTradition(legacy, traditionId, allyId, { practice = false, testBattle = false } = {}) {
    if (practice || testBattle) return { ok: false, error: "read-only", legacy: fresh(legacy) };
    const l = fresh(legacy);
    const t = (l.ledger.traditions || []).find((x) => x.id === traditionId);
    if (!t) return { ok: false, error: "unknown-tradition", legacy: l };
    if (!allyId) return { ok: false, error: "no-ally", legacy: l };
    const tier = L.traditionBonus(t).tier;
    if (tier === "nascent") return { ok: false, error: "not-established", legacy: l };
    t.sharedWith ??= [];
    if (!t.sharedWith.includes(allyId)) t.sharedWith.push(allyId);
    const key = `share>${allyId}`;
    l.valenceBonus[key] = (l.valenceBonus[key] || 0) + 1;
    return { ok: true, legacy: l, tradition: t, valence: 1 };
  }

  // A tradition helps its own techniques: its tier's control (fewer AP) and charge discount (fewer ΦF). A dead one
  // (decayed to 0 after it had grown) gives nothing until revived.
  const alive = (t) => t.strength > 0 || !t.invocations.some((iv) => iv.success);
  function bonuses(legacy) {
    const out = {};
    for (const t of fresh(legacy).ledger.traditions) {
      if (!alive(t)) continue;
      const b = L.traditionBonus(t), ids = t.pattern?.technique ? [t.pattern.technique] : t.pattern?.sequence ? t.pattern.sequence.split(">") : [];
      for (const id of ids) { const was = out[id]; if (!was || was.chargeDiscount < b.chargeDiscount) out[id] = { control: b.control, chargeDiscount: b.chargeDiscount, tradition: t.name, tier: b.tier }; }
    }
    return out;
  }
  function carry(legacy, { battle = null } = {}) {
    const l = fresh(legacy);
    const held = heldNow(l);
    return { bonuses: bonuses(l), memory: held, scribed: l.scribed.filter((d) => held.includes(d.id)).map((d) => ({ id: d.id, ability: abilityOf(d) })), battle };
  }

  // ── The Codex: parts, scribing, memory, books, donation ──
  // engine.js names a boss move boss_<boss>_<key>, in the sheet's own spelling, so the sheets decide what is one. Guessing
  // from the letters missed worldGoddess and christmasVillain (R-20261226-09). Boss data is read lazily: the pages load
  // boss-data.js after this file.
  const bossSheets = () => (BD || globalThis.ConceptCombatBossData)?.bosses || {};
  function bossKey(id) {
    for (const [boss, sheet] of Object.entries(bossSheets())) {
      const start = `boss_${boss}_`; if (!String(id || "").startsWith(start)) continue;
      const key = id.slice(start.length);
      if (Object.hasOwn(sheet.abilities || {}, key) || Object.hasOwn(sheet.enragedUnlocks || {}, key)) return { boss, key };
    }
    return null;
  }
  // Some older saves hold a boss art as if it were a learned move. It stays in the save, and counts for nothing: no slot,
  // no carry, no copy, and it never pushes a real memory out. Every reader of what is held asks heldNow.
  const mistakenHolds = (legacy) => (legacy?.memory?.held || []).filter((id) => bossKey(id));
  const heldNow = (legacy) => (legacy?.memory?.held || []).filter((id) => !bossKey(id));
  function partsOf(id, C) {
    const bk = bossKey(id), key = bk ? bk.key : id;
    const def = C?.abilities?.[id] || (bk ? bossAbility(C, bk) : null);
    const p = TP.resolveParts(def, key); if (!p) return null;
    return { ...p, source: id, sourceName: def?.name || id, ...(bk ? { boss: true, minStrength: BOSS_STRENGTH } : {}) };
  }
  function bossAbility(C, bk) { const B = bossSheets()[bk.boss] || null; return B ? (B.abilities?.[bk.key] || B.enragedUnlocks?.[bk.key] || null) : null; }
  const legendary = (l) => l.ledger.traditions.some((t) => t.strength >= BOSS_STRENGTH);
  const memorizable = (id, C) => !unmemorizableWhy(id, C);
  // Why a study can never be held (the Codex shows this instead of a dead end).
  function unmemorizableWhy(id, C) {
    if (bossKey(id)) return "boss art is never held";
    if (!C?.abilities?.[id]) return "unknown technique";
    if (C.abilities[id].formOnly) return "form-only";
    if (C.abilities[id].merge) return "merged technique";
    if (TP.PARTS[id]?.requires) return "sealed art";
    return null;
  }

  // Disassemble a memorized technique (it leaves memory: the notebook copy is consumed), or a finished study of a boss
  // move once you hold a legendary tradition.
  function disassemble(legacy, id, C) {
    const l = fresh(legacy), parts = partsOf(id, C);
    if (!parts) return { ok: false, error: "It resists analysis: no parts are known for it yet.", legacy: l };
    if (l.parts.some(p => p.source === id)) return { ok: false, error: "You already have unspent parts from this technique. Use those before taking it apart again.", legacy: l };
    if (parts.boss) {
      if (!l.journal.studies[id]?.complete) return { ok: false, error: "Finish a study of the boss's move first.", legacy: l };
      if (!legendary(l)) return { ok: false, error: `Boss arts need a legendary tradition (strength ${BOSS_STRENGTH}+).`, legacy: l };
    } else {
      if (!l.memory.held.includes(id)) return { ok: false, error: "Only a memorized technique can be taken apart.", legacy: l };
      l.memory.held = l.memory.held.filter((x) => x !== id); l.memory.forgotten[id] = true;
    }
    let serial = 1; while(l.parts.some(p => p.id === `part-${serial}-${id}`)) serial++;
    l.parts.push({ id: `part-${serial}-${id}`, ...parts });
    return { ok: true, legacy: l, parts };
  }
  // Transcribe (scribing desk B1b, SCRIBING_DESK.md section 4): copy a HELD technique's parts at the desk for Seeds and keep the memory copy (Take apart consumes it).
  // Price: transcribe.seeds + transcribe.perComponent x the technique's executable components, from the desk table (read lazily: the pages load desk-margin.js after this file).
  // One unspent bundle per technique, and one Transcribe of a technique per completed battle (`transcribedAt[id] = account.battles`). Atomic: every refusal returns the account untouched.
  function transcribe(account, id, C) {
    const fail = (error) => ({ ok: false, error, account });
    const T = (DM || globalThis.ConceptCombatDeskMargin)?.table?.transcribe; if (!T) return fail("The desk's prices are not loaded.");
    const l = fresh(account?.legacy), parts = partsOf(id, C);
    if (!parts) return fail("It resists analysis: no parts are known for it yet.");
    if (parts.boss) return fail("A boss art cannot be transcribed.");
    if (!l.memory.held.includes(id)) return fail("Only a held technique can be transcribed.");
    if (!memorizable(id, C)) return fail("That technique can't be held in memory, so it can't be transcribed.");   // SLICES.md B1b: held and memorizable
    const n = (parts.effects || []).length;
    if (!n) return fail("No adapters yet: it can still be Taken apart for its carrier.");
    if (l.parts.some((p) => p.source === id)) return fail("You already have unspent parts from this technique. Use those before copying it again.");
    const battles = account.battles || 0; if (l.transcribedAt[id] === battles) return fail("You have already transcribed this technique since your last battle.");
    const study = l.journal?.studies?.[id], waived = !!(study?.complete && !study.transcribed);   // B1d: a completed study waives the fee once
    const price = waived ? 0 : T.seeds + T.perComponent * n;
    if ((account.seeds || 0) < price) return fail(`Transcribing takes ${price} Seeds.`);
    let serial = 1; while (l.parts.some((p) => p.id === `part-${serial}-${id}`)) serial++;
    l.parts.push({ id: `part-${serial}-${id}`, ...parts }); l.transcribedAt[id] = battles;
    if (waived) study.transcribed = true;   // l is fresh()'s deep clone: the caller's study is untouched (B1c)
    return { ok: true, account: { ...account, seeds: (account.seeds || 0) - price, legacy: l }, parts, price, waived };
  }
  // An engine ability for a scribed technique (registered into C.abilities by the engine at battle start).
  // The pre-workshop branch below stays for ancient scribed defs in old saves; the desk that made them is gone.
  // The carried ability stamps the def's `rev` (0 when it has none): carryLegacy (engine/conditions.js) re-registers a work whose rev differs from the
  // registered one, so a Recopy or an Amend (a rev bump) is read by the next battle on the same page. Scribing desk slice X1.
  const abilityOf = (def) => ({ ...abilityBody(def), rev: def.rev || 0 });
  function abilityBody(def) {
    if (def.workshop && def.workshopAbility) return clone(def.workshopAbility);
    const extra = Object.assign({}, ...(def.riders || []).map((r) => RIDERS[r] || {}));
    const self = def.delivery === "field" || def.delivery === "self";
    return { name: def.name, tier: def.tier, concepts: def.concepts.slice(), delivery: def.delivery, target: self ? "self" : "enemy",
      area: extra.area || (self ? { shape: "radius", radius: 2 } : { shape: "single" }), cost: def.cost, tempoCost: def.ap, range: self ? 0 : Math.max(1, Number(def.range) || 4),
      potency: def.potency, damageType: def.damageType || "nigredo", effect: "damage", scribed: true, ...(def.delivery === "routed" ? { routeBudget: Math.max(2, Number(def.range) || 4) } : {}), ...(extra.knockback ? { knockback: extra.knockback } : {}),
      mechanism: `Scribed from ${(def.provenance || []).join(", ") || "parts"}.`, reveal: `${def.name} is a scribed work.`, prompt: "What did you build it from?" };
  }
  // Scribing desk landing 1 (B2b/B2c, R-20261104-01): held scribed works fill the desk shelf (DM.deskSlots) first;
  // the general slots hold learned techniques plus any scribed works past the shelf. One reading for memorize,
  // equip and both Memory displays, so none of them can disagree.
  const isScribedIn = (l) => (held) => l.scribed.some((d) => d.id === held);
  function memoryUse(account) {
    const M = DM || globalThis.ConceptCombatDeskMargin, l = fresh(account && account.legacy), desk = M ? M.deskSlots(account) : 1, u = L.generalUse({ held: heldNow(l) }, isScribedIn(l), desk);
    return { desk, general: u.used, slots: l.memory.slots, learned: u.learned.length,
      deskFree: u.scribed.length < desk, generalFree: u.used < l.memory.slots };
  }
  // desk: the account's desk slots (DM.deskSlots); a caller that cannot name it gets 1, the fewest, so memory never overfills.
  function memorizeStudy(legacy, id, C, desk = 1) {
    const l = fresh(legacy);
    if (!memorizable(id, C)) return { ok: false, error: "That technique can't be held in memory.", legacy: l };
    const mistaken = mistakenHolds(l); l.memory.held = heldNow(l);
    const r = L.memorize(l.memory, id, l.practice[id] || 0, MEMORIZE_AT, isScribedIn(l), desk);
    l.memory.held = [...mistaken, ...l.memory.held];
    return r.ok ? { ok: true, legacy: l, evicted: r.evicted, note: heldNote(id, C) } : { ok: false, error: `Needs practice ${r.need} (has ${l.practice[id] || 0}): finish a study and read a book, or study it twice.`, legacy: l };
  }
  // JI1f (R-20261124-13): what the Codex says beside a held instrument art. It stays memorizable, so its generic parts can still be
  // transcribed or taken apart, but the full art plays only from its instrument (the engine's instrument gate refuses it otherwise).
  const heldNote = (id, C) => TP.instrumentNote(TP.instrumentSource(C?.abilities?.[id]));
  function buyBook(legacy, book) {
    const l = fresh(legacy); l.practice[book.technique] = (l.practice[book.technique] || 0) + 1;
    return { legacy: l, price: BOOK_PRICE[book.tier] || BOOK_PRICE.drill };
  }
  function donate(legacy, id) {
    const l = fresh(legacy), st = l.journal.studies[id];
    if (!st?.complete) return { ok: false, error: "Only a finished study can be donated.", legacy: l };
    L.donateStudy(l.ledger, { technique: id, quality: 1 }); st.donated = true;
    return { ok: true, legacy: l, favor: l.ledger.favor };
  }
  function revive(legacy, id) { const l = fresh(legacy); const r = L.reviveTradition(l.ledger, id); return { ...r, legacy: l }; }
  const shop = (legacy, seed) => L.generateShop(fresh(legacy).ledger, { seed, slots: 3 }).map((b) => ({ ...b, price: BOOK_PRICE[b.tier] || BOOK_PRICE.drill }));

  return { MEMORIZE_AT, BOSS_STRENGTH, BOOK_PRICE, RIDERS, fresh, report, settle, found, shareTradition, bonuses, carry, partsOf, disassemble, transcribe, abilityOf,
    memorizeStudy, memoryUse, heldNow, mistakenHolds, isBossArt: (id) => !!bossKey(id), buyBook, donate, revive, shop, alive, legendary, memorizable, unmemorizableWhy };
});
