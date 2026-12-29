"use strict";
// Parley (Mala, 2026-10-08): talk your way out of a fight.
//
//   • Talk (an Insight action, unlocked by observing e.g. a Curious target) can make the target stand down.
//   • While someone stands down, "Come to terms" opens: try to agree to end the conflict. It doesn't always work; when
//     they decide it has to be fought, talk is locked between those two for the rest of the battle.
//   • NPCs talk from traits and side pressure. A successful talk means the player can't make hostile moves against them for
//     2 turns, and they offer terms the player may accept or decline (declining locks talk, just as their refusal does;
//     a winning foe's offer is the exception: declining it ends their offers to you, and they may still open a battle of minds).
//     Or they distract: the player can only target them. Annoying makes distractions likelier and longer.
//   • Stubborn units resist standing down and coming to terms; Agreeable ones lean in. Persuasive characters (actors,
//     politicians, leaders, lawyers, natural deceivers) talk better.
//   • Come to terms with every enemy left standing → non-lethal victory: Enemy Persuaded.
//
// State lives on s.parley = { locked: {"a|b": round}, holds: {"attacker>target": untilRound}, offers: {npcId: {to, until, kind, fromSide, toSide}}, made: {npcId: {kind: true}}, refused: {npcId: round},
// lastTalk: {npcId: round} }; persuaded units carry a.persuaded = { with, round }; distracted ones a.distracted = { by, until }.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("../bonds/bonds.js"));
  else root.ConceptCombatParley = factory(() => root.ConceptCombatBonds);   // bonds.js loads after this file; read it lazily
})(typeof self !== "undefined" ? self : this, function (bonds = () => null) {
  const rules = {
    termsCost: 15,              // AP to try coming to terms with someone standing down
    npcTalkCost: 20, npcTalkRange: 5, npcTalkCooldown: 2,
    npcTalkWant: 0.35, npcTalkWantAnnoying: 0.6,   // chance per turn a talkative NPC opens its mouth instead of fighting
    npcTalkBias: { outnumbered: 0.18, winning: 0.08, persuasive: 0.08, agreeable: 0.12,
      fearful: 0.16, proud: 0.2, brave: 0.2, ceiling: 0.9 },
    holdRounds: 2,              // a successful NPC talk: no hostile moves against them for 2 of your turns
    offerRounds: 2, dealRep: 5, letGoAt: 0.5,   // letGoAt: a winning foe lets you go, instead of asking you to join, once you are at this share of your Life Force or under (O4b)
    distractRounds: 1, distractRoundsAnnoying: 2, annoyingApTax: 10,
    standingMost: 0.15,         // a crew at standing 100 adds this to the chance of terms, one at 0 takes it away (R-20261122-21)
  };
  // Class/role characters built for this play (ids that don't exist yet are harmless).
  const PERSUADERS = { actor: 0.15, president: 0.15, pharaoh: 0.1, lawyer: 0.15, politician: 0.15, leader: 0.1, general: 0.1, super_villain: 0.1, detective: 0.05 };
  const SILVER_CONCEPTS = { deception: 0.1, legitimacy: 0.08, reciprocal_obligation: 0.05 };   // natural deceivers, officeholders, dealmakers

  const clamp = (p, lo = 0.05, hi = 0.9) => Math.max(lo, Math.min(hi, p));
  function roll(seed, tag) {
    let h = 2166136261 ^ (seed >>> 0);
    for (const c of String(tag)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const traitsOf = (u) => new Set((u?.traits || []).map((t) => (typeof t === "string" ? t : t?.id)).filter(Boolean));
  const has = (u, t) => traitsOf(u).has(t);
  const name = (u) => u?.name || u?.id || "someone";
  const hp = (u) => (u?.maxLF ? u.lf / u.maxLF : 1);

  const TAINT_TALK = 0.1;   // IR2 Tainted Blade: persuasion lost for the battle once sworn (Decisions: Leadline BD's recommendation, pending Mala)
  const PERSUASIVE = 0.15;   // same number as insight-data.js traits.persuasive.speech.chanceAdd (it was 0.1 before 2026-10-12)
  // How well this unit talks: persuasive trait, a role built for it, concepts that live in persuasion.
  function persuasion(u) {
    let p = (has(u, "persuasive") ? PERSUASIVE : 0) + (PERSUADERS[u?.character] || 0) + (u?.passives?.legitimacyAdd || 0) * 0.03 + (u?.passives?.glamourAdd || 0) * 0.02 + (u?.passives?.fameAdd || 0) * 0.01;   // Fame F1 (FAME.md E1): +0.01 a level; tests pin 0.01 to Fame.RULES.persuasionPer; the min(0.3) below stays last   // fine clothes speak (W4.3); awe aids persuasion until W2.1 Presence gives it its own checks
    let c = 0; for (const k of [u?.primary, u?.secondary]) c = Math.max(c, SILVER_CONCEPTS[k] || 0);
    const d = u?.foughtDirty ? TAINT_TALK : 0;   // IR2 (R-20261123-02): who swore Tainted Blade talks worse for the rest of the battle; never below 0
    if (has(u, "humanExperience")) return Math.max(0, Math.min(0.5, p + c + 0.2) - d);   // the Human Experience argues 20% better, past the usual cap
    return Math.max(0, Math.min(0.3, p + c) - d);
  }
  // The same sum as persuasion(), part by part, for the hover card's Persuasion breakdown (FAME.md E1;
  // loop 1a19d25e688). Keys name the source so the card can gate each part on what the viewer knows.
  // The arithmetic mirrors persuasion() exactly: total === persuasion(u), always.
  function persuasionBreakdown(u) {
    const parts = [];
    const pv = has(u, "persuasive") ? PERSUASIVE : 0; if (pv) parts.push({ key: "persuasive", value: pv });
    const rv = PERSUADERS[u?.character] || 0; if (rv) parts.push({ key: "role", ref: u.character, value: rv });
    const lv = (u?.passives?.legitimacyAdd || 0) * 0.03; if (lv) parts.push({ key: "legitimacy", value: lv });
    const gv = (u?.passives?.glamourAdd || 0) * 0.02; if (gv) parts.push({ key: "glamour", value: gv });
    const fv = (u?.passives?.fameAdd || 0) * 0.01; if (fv) parts.push({ key: "fame", value: fv });
    const p = pv + rv + lv + gv + fv;
    let c = 0, ck = null; for (const k of [u?.primary, u?.secondary]) if ((SILVER_CONCEPTS[k] || 0) > c) { c = SILVER_CONCEPTS[k]; ck = k; }
    if (c) parts.push({ key: "concept", ref: ck, value: c });
    const he = has(u, "humanExperience");
    if (he) parts.push({ key: "humanExperience", value: 0.2 });
    const cap = he ? 0.5 : 0.3, raw = Math.min(cap, p + c + (he ? 0.2 : 0)), d = u?.foughtDirty ? TAINT_TALK : 0;
    const dd = Math.min(d, raw); if (dd > 0) parts.push({ key: "foughtDirty", value: -dd });   // merge fix (1.3.578 stage, dolphin batch 10): the part shows only what it takes off the floored total, and is absent when that is nothing
    return { parts, total: Math.max(0, raw - d), capped: p + c + (he ? 0.2 : 0) > cap, cap };
  }
  // Mala: "having low life points might make a conversation more convincing because most people would rather not die,
  // less likely for someone like the Soldier. However this might not be true if you killed someones allies … if you kill
  // two out of three people, the third person might never forgive you and would rather fight to the death."
  const DUTY = { soldier: 0.2, knight: 0.4, samurai: 0.3, policeOfficer: 0.5, mma_fighter: 0.6 };   // how much fear of dying still counts
  const fallenAllies = (s, t) => Object.values(s.actors || {}).filter((u) => u.id !== t.id && u.side === t.side && u.defeated
    && !u.escaped && !u.noXp && !u.persuaded && !u.leaveReason).length;
  function willingness(s, t, speaker = null) {
    if (has(t, "noMasters")) return { add: 0, unforgiving: true, fallen: 0, note: `${name(t)} serves no master and treats with none: they'd rather fight to the end.` };   // No Masters (Eldritch F6): no terms, ever
    const fallen = fallenAllies(s, t), loyal = has(t, "loyal");
    const B = bonds(), friend = B && Object.values(s.actors || {}).find((u) => u.id !== t.id && u.side === t.side && u.defeated && !u.escaped && !u.persuaded && B.maxFriends(t, u));
    if (friend) return { add: 0, unforgiving: true, fallen, note: `${name(t)} will never forgive what happened to ${name(friend)}: they'd rather fight to the end.` };   // max friendship
    if (fallen >= 2 || (fallen >= 1 && loyal)) return { add: 0, unforgiving: true, fallen,
      note: `${name(t)} won't forgive ${fallen === 1 ? "a fallen ally" : `${fallen} fallen allies`}${loyal && fallen === 1 ? " (loyal)" : ""}: they'd rather fight to the end.` };
    const hurt = 1 - hp(t), duty = DUTY[t.character] ?? 1;
    const add = 0.35 * hurt * duty - (fallen ? 0.2 : 0);
    // A18: the note's crowd × must match the chance (pass the speaker so COMPANY_BY_RANK applies).
    return { add, unforgiving: false, fallen,
      note: [stillFighting(s, t) ? `${stillFighting(s, t)} of their allies still fighting: ×${companyMul(s, t, speaker)}` : "", stanceTalk(s, t)?.note || "", hurt > 0.3 ? `hurt (${Math.round(hp(t) * 100)}% LF)${duty < 1 ? ", but duty outweighs fear" : ": they'd rather not die"}` : "", fallen ? "an ally has fallen: −20%" : ""].filter(Boolean).join("; ") };
  }
  // Mala: "talking down only works if you can speak their language, so trying to talk down a boar wouldnt work, unless
  // you had a speak with animals trait, and most monsters are mindless beasts as well except maybe the vampire but the
  // vampire doesnt see you as an equal so they wouldnt speak with you unless you were an immortal (unlikely)".
  const IMMORTALS = new Set(["bastet"]);   // immortal by nature, whatever traits they drew
  const ANIMALS = new Set(["feralPig", "mutant_boar"]);
  const MINDLESS = new Set(["termites", "gaia", "boss-kaiju"]);
  function speech(u) {
    const monster = u?.monster || u?.dream?.key || (u?.kind === "dreamMonster" ? u.monster : null);
    if (monster === "vampire") return "vampire";
    if (monster || u?.wild || MINDLESS.has(u?.character)) return "mindless";
    if (ANIMALS.has(u?.character)) return "animal";
    return "person";
  }
  // null = they can hold a conversation; otherwise why not.
  function language(a, t) {
    const k = speech(t);
    if (t?.character === "titan_mech") return "The pilot can't hear you through the armour.";   // titan-slayer-mech-spec: once they climb out, they can be talked to
    if (k === "mindless") return `${name(t)} is a mindless thing; there's no one in there to talk to.`;
    if (k === "animal" && !has(a, "speakWithAnimals")) return `${name(t)} is an animal; talking it down needs the Speak with Animals trait.`;
    if (k === "vampire" && !isImmortal(a)) return `The vampire doesn't see ${name(a)} as an equal; it speaks only to immortals.`;
    if (speech(a) !== "person" && k === "person") return `${name(a)} can't speak with people.`;
    return null;
  }
  // Mala: "talk does feel overpowered … the chances should be greatly reduced if multiple enemies are on the field,
  // because you would have to essentially convince them to not help their friends fight you". One-on-one is unchanged.
  // A18 Crowd Work (perks S1a): the speaker's crowdWork rank softens the table (still multiplies).
  const COMPANY = [1, 0.4, 0.2, 0.1];   // × by allies still fighting beside them (0, 1, 2, 3+)
  const COMPANY_BY_RANK = { 0: COMPANY, 1: [1, 0.5, 0.3, 0.15], 2: [1, 0.6, 0.4, 0.2] };
  const stillFighting = (s, t) => Object.values(s.actors || {}).filter((u) => u.id !== t.id && u.side === t.side && !u.defeated
    && !u.notArrived && !u.persuaded).length;
  const companyMul = (s, t, speaker = null) => {
    const rank = Math.min(2, Math.max(0, Math.floor(speaker?.perkMods?.ranks?.crowdWork || 0)));
    const table = COMPANY_BY_RANK[rank] || COMPANY;
    return table[Math.min(table.length - 1, stillFighting(s, t))];
  };
  const lean = (u, stubborn, agreeable) => (has(u, "stubborn") ? -stubborn : 0) + (has(u, "agreeable") ? agreeable : 0);

  // I-03 Valence → Parley (perks S1a; Chef W4 adds meal valenceBonus). Factions registers the reader at install via useValence.
  // Formula (R-20261109-12 + A01): min(0.25 + 0.04×rank, valence×(0.04 + 0.02×rank)); valence is target→speaker; ≤0 gives 0.
  const SECRET_ENCOUNTERS = new Set(["secretWarrior", "secretWarriorNext"]);
  const UNREASONABLE_TRAITS = new Set(["stubborn", "vengeful", "proud", "rivalrous", "neverGiveUp", "devoutBeliever", "fullBeliever"]);
  const WIN_OVER_THRESHOLD = 3;
  let valenceFn = null;
  const useValence = (fn) => { valenceFn = typeof fn === "function" ? fn : null; };
  const valenceOf = (s, a, b) => (valenceFn && a && b ? Number(valenceFn(s, a, b)) || 0 : 0);   // Chef W2: the guest AI's warmth term (banquet/banquet.js guestLean)
  function valenceAdd(s, speaker, subject) {
    if (!valenceFn || !speaker || !subject) return 0;
    const noMeal = SECRET_ENCOUNTERS.has(s?.encounter);   // R-20261125-11: secret fights exclude the meal share from talk/terms odds (natural valence stays)
    const v = Math.max(0, Number(valenceFn(s, subject, speaker, noMeal ? { noMeal: true } : undefined)) || 0);
    if (v <= 0) return 0;
    const rank = Math.max(0, Math.floor(speaker?.perkMods?.ranks?.warmReception || 0));
    const cap = 0.25 + 0.04 * rank;
    return Math.min(cap, v * (0.04 + 0.02 * rank));
  }
  // Reputation R3 (muse-ledger-sockets-spec T6, R-20261122-21): how the listener's crew thinks of you tips a close parley.
  // engine/factions.js registers the reader: (s, listener) => { crew, standing 0 to 100 }, or null for someone with no crew.
  // The standing is the player's own, so it speaks only for the player's side.
  let standingFn = null;
  const useStanding = (fn) => { standingFn = typeof fn === "function" ? fn : null; };
  const standingOf = (s, speaker, subject) => (standingFn && speaker?.side === "player" && subject ? standingFn(s, subject) : null);
  const standingAdd = (s, speaker, subject) => { const r = standingOf(s, speaker, subject); return r ? (r.standing - 50) / 50 * rules.standingMost : 0; };
  const mealBonus = (s, a, b) => { const n = s?.valenceBonus?.[`${a?.id}>${b?.id}`]; return Number.isFinite(n) ? n : 0; };
  const isPlayerUnit = (u) => !!u && (u.id === "player" || u.controller === "player");
  function isHostSide(s, u) {
    if (!u || !s?.chef) return false;
    for (const [hostId, rec] of Object.entries(s.chef)) {
      const hostSide = rec?.side || s.actors?.[hostId]?.side || s.film?.saved?.actors?.[hostId]?.side;
      if (hostSide && hostSide === u.side) return true;
    }
    return false;
  }
  // Chef W4 (CHEF.md 3g): a unit that can be won over by a shared meal (six gates from existing data, no per-character dials).
  function reasonable(s, u) {
    if (!u || u.defeated || u.notArrived || u.husk || u.persuaded) return false;
    if (speech(u) !== "person") return false;
    if (u.boss || u.character === "boss-tallyman" || SECRET_ENCOUNTERS.has(s?.encounter)) return false;
    if (willingness(s, u).unforgiving) return false;
    for (const tr of traitsOf(u)) if (UNREASONABLE_TRAITS.has(tr)) return false;
    if (isHostSide(s, u)) return false;
    return true;
  }
  // Chef W4 (CHEF.md 3g(a)): soft AI reluctance. Meal-sourced warmth >= 3 skips this opponent as an AI target;
  // natural valence alone never triggers it, player units are never refused, apply() still validates, and self-defence lifts it.
  function reluctant(s, u, o) {
    if (!s || !u || !o || u.id === o.id || u.side === o.side || isPlayerUnit(u)) return false;
    if (!valenceFn || mealBonus(s, u, o) <= 0 || !reasonable(s, u)) return false;
    if (Number(valenceFn(s, u, o)) < WIN_OVER_THRESHOLD) return false;
    if (u.lastHit?.by === o.id && (u.lastHit.round == null || s.round - u.lastHit.round <= 1)) return false;   // self-defence lifts reluctance
    return true;
  }
  // Chef W4 (CHEF.md 3g(b)): turn-start surrender for a reasonable AI enemy warmed by a meal (valence >= 3, meal-sourced > 0).
  // Reuses persuade() so the battle ends via the existing non-lethal "Enemy Persuaded" outcome and pays Fame (R-20261123-33).
  function winOver(s, u, H) {
    if (!s || !u || u.side !== "enemy" || isPlayerUnit(u) || !valenceFn || !reasonable(s, u)) return null;
    const warm = Object.values(s.actors || {})
      .filter((o) => o && o.id !== u.id && o.side !== u.side && o.side !== "bystander" && o.side !== "wild"
        && !o.defeated && !o.notArrived && !o.persuaded && !o.husk
        && mealBonus(s, u, o) > 0 && Number(valenceFn(s, u, o)) >= WIN_OVER_THRESHOLD)
      .sort((p, q) => (Number(valenceFn(s, u, q)) - Number(valenceFn(s, u, p))) || ((q.side === "player" ? 1 : 0) - (p.side === "player" ? 1 : 0)))[0] || null;
    if (!warm) return null;
    persuade(s, u, warm);
    H?.log?.(s, { kind: "parley", actor: u.id, target: warm.id,
      text: `${name(u)} would rather stand down than hurt ${name(warm)}.`,
      why: ["Won over: a reasonable opponent warmed to valence 3+ by a shared meal stands down instead of fighting."] });
    return warm;
  }
  // Chef W4 (CHEF.md 3g(c)): player-controlled units are never forced; log a hint once per meal-warmed opponent at valence >= 3.
  function fondHint(s, u, H) {
    if (!s || !u || u.defeated || u.notArrived || !isPlayerUnit(u) || !valenceFn) return [];
    const out = [];
    for (const o of Object.values(s.actors || {})) {
      if (!o || o.id === u.id || o.side === u.side || o.side === "bystander" || o.side === "wild"
        || o.defeated || o.notArrived || o.persuaded || o.husk) continue;
      if (mealBonus(s, u, o) <= 0 || Number(valenceFn(s, u, o)) < WIN_OVER_THRESHOLD) continue;
      const k = `${u.id}>${o.id}`, hints = (P(s).fondHint ||= {});
      if (hints[k]) continue;
      hints[k] = s.round;
      out.push(o);
      H?.log?.(s, { kind: "parley", actor: u.id, target: o.id, text: `${name(u)} is fond of ${name(o)}.`,
        why: ["Meal warmth: valence 3+ toward an opponent (hint only; player-controlled units act freely)."] });
    }
    return out;
  }

  const key = (a, b) => [a, b].sort().join("|");
  const P = (s) => (s.parley ||= { locked: {}, holds: {}, offers: {}, lastTalk: {} });
  const locked = (s, a, b) => !!s.parley?.locked?.[key(a, b)];
  function lock(s, a, b) { P(s).locked[key(a, b)] = s.round; for (const id of [a, b]) if (s.parley.offers[id]) delete s.parley.offers[id]; }
  const standingDown = (s, u) => !!u?.standDownUntil && u.standDownUntil >= s.round;
  // C6b (R-20261109-27): Listening on the subject adds 10 points for anyone on the caster's side. 0 when it has lapsed.
  function listeningAdd(s, speaker, subject) {
    const L = subject?.status?.listening;
    if (!L || !speaker || speaker.side !== L.side || s.round > L.until) return 0;
    return (L.points || 0) / 100;
  }
  const withListening = (s, speaker, subject, p) => Math.min(0.9, p + listeningAdd(s, speaker, subject));

  // Crossings P1 (claude-crossings-spec section 2; R-20261110-05, R-20261130-38): the listener's side stance, as Spirit read it
  // this round (s.spirit[side], the cache Spirit.cached reads), scales talk and terms after the company multiplier. Provisional
  // numbers (Decision 2). Even, hidden or an unread side: ×1 and no note.
  const STANCE_TALK = { outnumbered: { mul: 1.25, note: "their side is losing: ×1.25" }, winning: { mul: 0.6, note: "their side is winning: ×0.6" } };
  const stanceTalk = (s, t) => { const c = s.spirit?.[t?.side]; return (c && c.round === s.round && STANCE_TALK[c.stance]) || null; };
  const stanceMul = (s, t) => stanceTalk(s, t)?.mul ?? 1;
  // Chance that Talk makes the subject stand down (replaces the flat 50% / guarded 25%).
  function talkChance(s, observer, subject, guarded = has(subject, "guarded")) {
    if (language(observer, subject)) return 0;
    const w = willingness(s, subject, observer); if (w.unforgiving) return 0;
    return withListening(s, observer, subject, clamp((guarded ? 0.25 : 0.5) + persuasion(observer) + lean(subject, 0.25, 0.2) + w.add + valenceAdd(s, observer, subject)) * companyMul(s, subject, observer) * stanceMul(s, subject));
  }
  // Why Talk can't even be tried right now (language, a closed conversation, a grudge), or null.
  function cannotTalk(s, a, t) {
    return language(a, t) || (locked(s, a.id, t.id) ? `${name(t)} decided this has to be fought; talk is closed between you.` : null)
      || (willingness(s, t, a).unforgiving ? willingness(s, t, a).note : null);
  }
  function resolveTalk(s, observer, subject, guarded) {
    const w = willingness(s, subject, observer);
    if (w.unforgiving) return { outcome: "nothing", chance: 0, effects: [], text: `Talk: ${w.note}` };
    const p = talkChance(s, observer, subject, guarded), ok = roll(s.seed, `talk:${observer.id}>${subject.id}:${s.round}`) < p;
    return { outcome: ok ? "standDown" : "nothing", chance: p, effects: ok ? [{ kind: "standDown", target: subject.id, rounds: 2 }] : [],
      text: `Talk: ${name(subject)} ${ok ? "stands down" : "doesn't take it"}.` };
  }

  // Come to terms: the player (or anyone) with someone standing down.
  function termsChance(s, a, t, crew = standingAdd(s, a, t)) {   // crew: what standing adds; standingNote passes 0 to see the chance without it
    if (language(a, t)) return 0;
    const w = willingness(s, t, a); if (w.unforgiving) return 0;
    return withListening(s, a, t, clamp(0.35 + persuasion(a) + lean(t, 0.3, 0.25) + w.add + valenceAdd(s, a, t) + crew) * companyMul(s, t, a) * stanceMul(s, t));
  }
  // What standing changes in this chance, after the crowd and the limits have had their say: "Standing with Court: +8".
  function standingNote(s, a, t) {
    const n = Math.round(termsChance(s, a, t) * 100) - Math.round(termsChance(s, a, t, 0) * 100);
    return n ? `Standing with ${standingOf(s, a, t).crew}: ${n > 0 ? "+" : "−"}${Math.abs(n)}` : "";
  }
  function canTerms(s, a, t) {
    if (!t || t.defeated || t.side === a.side) return "There's no one to come to terms with.";
    if (t.persuaded) return `${name(t)} has already come to terms.`;
    const tongue = language(a, t); if (tongue) return tongue;
    if (locked(s, a.id, t.id)) return `${name(t)} decided this has to be fought; talk is closed between you.`;
    if (!standingDown(s, t)) return `${name(t)} isn't standing down; there's nothing to build terms on yet.`;
    const w = willingness(s, t, a); if (w.unforgiving) return w.note;
    if (a.tempo < rules.termsCost) return `Coming to terms needs ${rules.termsCost} action points.`;
    return null;
  }
  function persuade(s, u, other) {
    u.persuaded = { with: other.id, round: s.round }; u.standDownUntil = 0; u.forceTarget = null;
    if (s.parley) { delete s.parley.offers[u.id]; for (const k of Object.keys(s.parley.holds)) if (k.endsWith(`>${u.id}`)) delete s.parley.holds[k]; }
  }
  // What agreeing does (R-20261214-02): they leave when the turn ends; the last of a side ends the battle there and then.
  const outNow = (s, u) => `${name(u)} is out of the fight${Object.values(s.actors || {}).some((o) => o.side === u.side && !o.persuaded && !o.defeated && !o.notArrived) ? ", and leaves at the end of this turn" : ""}.`;
  function comeToTerms(s, a, t, H) {
    const p = termsChance(s, a, t), w = willingness(s, t, a), ok = roll(s.seed, `terms:${a.id}>${t.id}:${s.round}`) < p;
    const ear = listeningAdd(s, a, t) ? ` Listening: +${Math.round(listeningAdd(s, a, t) * 100)}.` : "", crew = standingNote(s, a, t) ? ` ${standingNote(s, a, t)}.` : "";
    if (ok) {
      persuade(s, t, a);
      H.log(s, { kind: "parley", actor: a.id, target: t.id, text: `${name(a)} and ${name(t)} come to terms. ${outNow(s, t)}`,
        why: [`Chance ${Math.round(p * 100)}%: persuasion, ${name(t)}'s temperament${has(t, "stubborn") ? " (stubborn)" : has(t, "agreeable") ? " (agreeable)" : ""}${w.note ? `; ${w.note}` : ""}.${ear}${crew}`] });
    } else if (t.status?.oliveBranch) {
      delete t.status.oliveBranch; t.standDownUntil = 0;
      H.log(s, { kind: "parley", actor: a.id, target: t.id, text: `${name(t)} won't come to terms, and the olive branch keeps the talk open.`,
        why: [`Chance was ${Math.round(p * 100)}%. The next failure does not close talk.${ear}${crew}`] });
    } else {
      lock(s, a.id, t.id); t.standDownUntil = 0;
      H.log(s, { kind: "parley", actor: a.id, target: t.id, text: `${name(t)} won't come to terms: "Then we have to fight." Talk is closed between ${name(a)} and ${name(t)} for the rest of the battle.`,
        why: [`Chance was ${Math.round(p * 100)}%.${w.note ? ` ${w.note[0].toUpperCase()}${w.note.slice(1)}.` : ""}${ear}${crew}`] });
    }
    return ok;
  }

  // O1 changes the desire to speak, never persuasion odds. The speaker
  // knows only the assessment Spirit actually made for its side this round.
  function talkWant(s, npc, preacher) {
    const traits = traitsOf(npc), bias = rules.npcTalkBias;
    const floor = traits.has("talkative") || preacher
      ? (traits.has("annoying") ? rules.npcTalkWantAnnoying : rules.npcTalkWant) : 0;
    const read = s.spirit?.[npc.side], stance = read?.round === s.round ? read?.stance : null;
    let want = floor;
    if (stance === "outnumbered") want += bias.outnumbered;
    else {
      if (stance === "winning") want += bias.winning + (traits.has("greedy") || traits.has("ambitious") ? bias.winning : 0);
      if (traits.has("proud")) want -= bias.proud;
      if (traits.has("brave")) want -= bias.brave;
    }
    if (traits.has("persuasive")) want += bias.persuasive;
    if (traits.has("agreeable")) want += bias.agreeable;
    if (traits.has("fearful") && hp(npc) < 1) want += bias.fearful;
    return { floor, want: clamp(want, floor, bias.ceiling) };
  }
  // Talk and Offers O2. Only an actual offer spends a kind. A failed attempt,
  // distraction or Mind Duel still uses the ordinary talk cooldown.
  // letGo and joinYou are a winning foe's own words, and Mala's (R-20261224-44, R-20261224-48): don't reword them. pass is a losing foe who wants to get by.
  const OFFER_LINES = {
    joinAlly: ["Join our side."],
    pass: ["Stand aside and I take what I came for. Nobody else gets hurt."],
    letGo: ["Last chance to flee.", "Leave. Come back when you're stronger.", "You don't have to fall here. Rise. Run.", "Fly away little bird."],
    parted: "You stand aside. {foe} takes what it came for.",
    letGoParted: "{foe} lets you go.",
    joinYou: ["You've been fighting what you want. I can give it to you.", "We're the good guys here, can't you see that?", "It doesn't have to be this way. Take my hand."],
    joinYouParted: "You join {foe}."
  };
  const offerLine = (id, u) => OFFER_LINES[id].replace("{foe}", () => name(u));
  // One of the foe's lines, by the battle, the foe and the round: roll() is a hash, so nothing is drawn from the battle and a replay says the same.
  const pickOffer = (s, id, u, lines = OFFER_LINES[id]) => lines[Math.floor(roll(s.seed, `offerLine:${id}:${u.id}:${s.round}`) * lines.length)];
  const spokenOffer = (s, id, u) => `${name(u)}: ${pickOffer(s, id, u)}`;
  const objective = s => s.rules?.scenario?.objective?.kind;
  const pursuing = (s, npc) => npc.side === "enemy" && !!objective(s) && objective(s) !== "classic";
  const mayPass = (s, npc) => npc.side === "villain" || pursuing(s, npc);
  function offerKind(s, npc, t = null) {
    const used = s.parley?.made?.[npc.id] || {};
    const read = s.spirit?.[npc.side];
    const winning = isWinning(s, npc);
    if (t && t.id !== "player" && t.side === "player") {   // O3: the ask is for one of the player's allies; talk at anyone else keeps its old rules
      return !used.joinAlly && winning ? "joinAlly" : null;
    }
    if (t && t.id === "player" && s.parley?.refused?.[npc.id] != null) return "minds";   // O4c (R-20261224-55): you turned a winning foe down, so no more offers; a battle of minds is still theirs to open
    if (t && t.id === "player" && !used.pass && winning && mayPass(s, npc) && hp(t) <= rules.letGoAt) return "pass";   // O4b: you are hurt and they are winning, so they let you go
    if (t && t.id === "player" && !used.joinYou && winning) return "joinYou";   // O4: the player invitation is its own kind
    if (used.pass || !mayPass(s, npc)) return used.standDown ? null : "standDown";
    if (used.standDown) return "pass";
    const bias = rules.npcTalkBias;
    const pass = read?.round === s.round && read.stance === "outnumbered" ? bias.outnumbered : 0;
    const peace = (has(npc, "agreeable") ? bias.agreeable : 0) + (has(npc, "fearful") && hp(npc) < 1 ? bias.fearful : 0);
    return pass > peace ? "pass" : "standDown";
  }
  const isWinning = (s, npc) => s.spirit?.[npc.side]?.round === s.round && s.spirit[npc.side].stance === "winning";
  // A speaker can spend one offer of each kind per battle. The two invitations
  // (joinAlly and joinYou) have distinct keys, independent of the recipient.
  function recordOffer(s, npc, kind) {
    const used = (P(s).made ||= {})[npc.id] ||= {};
    if (used[kind]) return false;
    used[kind] = true;
    return true;
  }
  function makeOffer(s, npc, t, kind, H) {
    if (!recordOffer(s, npc, kind)) return null;
    const offer = s.parley.offers[npc.id] = { to: t.id, until: s.round + rules.offerRounds, kind, fromSide: npc.side, toSide: t.side, ...(kind === "pass" && isWinning(s, npc) ? { letGo: true } : {}) };   // letGo stays on the offer: what was said holds, even if the battle turns before you answer
    if ((kind === "pass" || kind === "joinYou") && npc.side === "villain" && H.Factions) {
      // Keep the hunted crew from the moment of the offer. Never charge a bystander.
      const forced = npc.forceTargetUntil >= s.round && s.actors[npc.forceTarget];
      const hunted = forced && !forced.defeated && !forced.notArrived && forced.side === t.side ? forced : t;
      const up = H.Factions.standingKey(npc), down = H.Factions.standingKey(hunted);
      if (up !== down) offer.crews = { up, down };
    }
    return offer;
  }
  // Like useStanding above, keep the engine's ledger out of a standalone Parley.
  // The same quote is read on display and acceptance, even if a crew just reached its limit.
  let quoteRep = null;
  const useDealQuote = fn => { quoteRep = fn; };
  function dealChanges(s, o) {
    if (!o.crews || !quoteRep) return [];
    return [quoteRep(s, o.crews.up, rules.dealRep), quoteRep(s, o.crews.down, -rules.dealRep)].filter(r => r?.delta);
  }
  // Letting them pass and joining them end the battle the same way (partWays), so both buttons read these sentences.
  function partingTerms(s, o) {
    const standing = dealChanges(s, o).map(r => `${r.crew} ${r.delta > 0 ? "+" : "−"}${Math.abs(r.delta)}`);
    const loss = objective(s) && objective(s) !== "classic" ? " You give up the objective." : "";
    const dirty = (s.declarations || []).some(d => d.boon === "taintedBlade" && s.actors[d.actor]?.side === "player") ? " Fighting dirty still costs you Fame." : "";   // account/fame.js foughtDirty: won, lost or parted
    const rep = standing.length ? " Reputation changes by " + standing.join(", ") + "." : "";
    return `The battle ends without a winner.${loss} No loot, Fame or scenario prize.${dirty} No XP for foes still standing. Open contracts stay open.${rep} No AP cost.`;
  }
  const passHelp = (s, npc, o) => `${o.letGo ? `Leave while ${name(npc)} lets you.` : `Let ${name(npc)} pass and take what they came for.`} ${partingTerms(s, o)}`;
  const joinHelp = (s, npc, o) => `Join ${name(npc)}. Nobody is hired and the story doesn't change. ${partingTerms(s, o)}`;
  const fromWinner = (o) => o.kind === "joinYou" || !!o.letGo;   // both are made by a foe whose side is winning
  const refuseHelp = (npc) => `Decline for free. ${name(npc)} makes you no more offers this battle, but can still open a battle of minds.`;
  function validOffer(s, npc, o) {
    const t = o && s.actors[o.to];
    return !!(o && t && npc && !s.outcome && o.until >= s.round && !npc.defeated && !npc.persuaded && !npc.notArrived &&
      !npc.escaped && !npc.husk && !t.defeated && !t.notArrived && !t.escaped && !t.husk && npc.side !== t.side &&
      (o.fromSide == null || o.fromSide === npc.side) && (o.toSide == null || o.toSide === t.side) &&
      !locked(s, npc.id, t.id) && (o.kind !== "pass" || mayPass(s, npc)) && (o.kind !== "joinYou" || t.id === "player"));
  }
  function pruneOffers(s) {
    if (!s.parley?.offers) return;
    for (const [id, o] of Object.entries(s.parley.offers)) if (!validOffer(s, s.actors[id], o)) delete s.parley.offers[id];
  }
  function talkReady(s, npc, t = null) {
    const last = s.parley?.lastTalk?.[npc.id];
    return !npc.summon && !npc.persuaded && !standingDown(s, npc) && !!offerKind(s, npc, t) &&
      (last == null || s.round - last >= rules.npcTalkCooldown);
  }
  // O3 rework 2 (Bightline EX return + R-20261222-41): say who CAN be bought, so new kinds stay loyal by default.
  // Buyable: a hired blade that carries no stay flag, or an ordinary fighter with a character of their own and none
  // of the stay flags. Mirrors, ledgers, beasts, called dreams, summons and the rest never reach the question.
  // One predicate feeds both the targeting below and the weighing, so the two can never drift apart again.
  const earnedAlly = (s, u) => u?.side === "player" && !!s.earnedAllies?.includes(u.character);   // AL2 (R-20261222-93): an ally on your list, whatever brought them here today
  function canBeBought(s, u) {
    if (!u || u.defeated || earnedAlly(s, u)) return false;
    if (u.character === "kaipo" || u.kaipo || u.summon || u.summonBinding || u.communed || u.companion || u.tamed || u.beast || u.mirrorOf
      || u.ledgerOwner || u.permanentAlly || u.controller === "player" || u.soulOf || u.safeConduct
      || u.hired?.kind === "kin" || u.awakened || u.landArrival || u.category === "hero") return false;
    return !!(u.hired || u.character);
  }
  function joinAllyTarget(s, npc, dist) {
    const read = s.spirit?.[npc.side];
    if (read?.round !== s.round || read.stance !== "winning" || s.parley?.made?.[npc.id]?.joinAlly) return null;
    const allies = Object.values(s.actors).filter((u) => u && u.id !== "player" && u.side === "player" && npc.side !== "player"
      && !u.notArrived && !u.escaped && !u.husk && !u.persuaded && canBeBought(s, u)
      && dist(s, npc.x, npc.y, u.x, u.y) <= rules.npcTalkRange && !language(npc, u) && !cannotTalk(s, u, npc) && !locked(s, npc.id, u.id));
    allies.sort((a, b) => hp(a) - hp(b));
    return allies[0] || null;
  }
  function npcTalkTarget(s, npc, dist, preacher = false, committed = null) {   // preacher: a believer talks without being talkative (engine/ai.js trait acts)
    if (npc.tempo < rules.npcTalkCost) return null;
    const ally = joinAllyTarget(s, npc, dist);
    const p = Object.values(s.actors).find((u) => u.id === "player" && !u.defeated && u.side !== npc.side);
    const t = ally && talkReady(s, npc, ally) ? ally
      : (p && talkReady(s, npc, p) && dist(s, npc.x, npc.y, p.x, p.y) <= rules.npcTalkRange && !language(npc, p) && !cannotTalk(s, p, npc) ? p : null);
    if (!t) return null;
    const { floor, want } = talkWant(s, npc, preacher);
    if (!want) return null;
    // The Offer stages one attempt, after all the usual ally checks. The answer is still the ally's.
    if (s.round === 1 && t === ally && npc.id === s.rules?.scenario?.openingOffer) return t;
    const draw = roll(s.seed, `wantTalk:${npc.id}:${s.round}`);
    // Keep every old talker roll. Extra openings yield to a ready combat commitment.
    if (draw >= want || (draw >= floor && committed?.(s, npc))) return null;
    return t;
  }
  function npcTalkOdds(npc, t) {
    const talk = clamp(0.3 + persuasion(npc) + lean(t, 0.2, 0.15), 0.05, 0.7);
    const distract = clamp((has(npc, "annoying") ? 0.45 : 0.25), 0, 0.9 - talk);
    return { talk, distract };
  }
  function weighJoinAlly(s, npc, ally, H) {
    if (!canBeBought(s, ally)) return false;   // O3 rework 2: the stay rule lists who can be bought, never who cannot — mirrors, ledgers, beasts and called dreams stay loyal by default (same predicate as the targeting)
    const player = s.actors?.player;
    const forPlayer = (H.Orders?.respectOf?.(s, player?.id, ally.id) ?? 0)
      + (H.Orders?.trustOf?.(s, player?.character, ally.character) ?? 0)
      + Math.max(0, valenceOf(s, ally, player));
    const forFoe = valenceOf(s, ally, npc) + (has(ally, "greedy") ? 2 : 0) + (has(npc, "persuasive") ? 1 : 0);
    return forFoe > forPlayer;
  }
  function npcTalk(s, npc, t, H) {
    if (!talkReady(s, npc, t) || locked(s, npc.id, t.id)) return "nothing";
    const kind = offerKind(s, npc, t);
    P(s).lastTalk[npc.id] = s.round;
    if (kind === "joinAlly") {
      recordOffer(s, npc, "joinAlly");
      // O5 uses the same speaker lookup as a mind duel. A voice may supply just one kind of line.
      const own = H.MindDuel?.voiceOf?.(s, npc.id)?.offer?.join;
      const invitation = pickOffer(s, "joinAlly", npc, own?.length ? own : OFFER_LINES.joinAlly);
      const askLine = `${name(npc)} turns to ${name(t)}: "${invitation}"`;
      H.log(s, { kind: "parley", actor: npc.id, target: t.id, speaker: npc.id, recipient: t.id, line: askLine, quote: invitation, offer: "joinAlly", text: askLine });
      if (weighJoinAlly(s, npc, t, H)) {
        if (H.applyAllegiance) H.applyAllegiance(s, t, npc.side);
        else t.side = npc.side;
        const yesLine = `${name(t)} joins ${name(npc)}'s side.`;
        H.log(s, { kind: "parley", actor: t.id, target: npc.id, speaker: t.id, recipient: npc.id, line: yesLine, offer: "joinAlly", accepted: true, text: yesLine });
      } else {
        lock(s, npc.id, t.id);
        const noLine = `${name(t)} looks at you and stays.`;
        H.log(s, { kind: "parley", actor: t.id, target: npc.id, speaker: t.id, recipient: npc.id, line: noLine, offer: "joinAlly", accepted: false, text: noLine });
      }
      return "joinAlly";
    }
    const { talk, distract } = npcTalkOdds(npc, t), r = roll(s.seed, `npcTalk:${npc.id}>${t.id}:${s.round}`);
    if (r < talk && kind === "pass") {
      const offer = makeOffer(s, npc, t, kind, H);
      H.log(s, { kind: "parley", actor: npc.id, target: t.id, offer: kind, text: spokenOffer(s, offer.letGo ? "letGo" : "pass", npc),
        why: [passHelp(s, npc, offer), offer.letGo ? refuseHelp(npc) : "Decline for free and close talk for this battle."] });
      return "pass";
    }
    if (r < talk && kind === "joinYou" && t.id === "player") {
      const offer = makeOffer(s, npc, t, kind, H);
      const line = spokenOffer(s, "joinYou", npc);
      H.log(s, { kind: "parley", actor: npc.id, target: t.id, speaker: npc.id, recipient: t.id, line, offer: kind, text: line,
        why: [joinHelp(s, npc, offer), refuseHelp(npc)] });
      return "joinYou";
    }
    if (r < talk && H.MindDuel) return "talk";   // Mind duel: the handler opens a battle of minds instead of the old hold+offer
    if (r < talk && kind !== "minds") {
      const holdRounds = has(t, "perfectConcentration") ? (s.rules?.concentration?.perfect?.holdRounds ?? rules.holdRounds) : rules.holdRounds;
      s.parley.holds[`${t.id}>${npc.id}`] = s.round + holdRounds;
      makeOffer(s, npc, t, kind, H);
      H.log(s, { kind: "parley", actor: npc.id, target: t.id, text: `${name(npc)} talks ${name(t)} down: no hostile moves against ${name(npc)} for ${holdRounds} turn${holdRounds === 1 ? "" : "s"}. ${name(npc)} offers to come to terms.`,
        why: ["Accept to end the fight with them (they leave it); decline and talk is closed between you for the rest of the battle."] });
      return "talk";
    }
    if (r < talk + distract) {
      if (has(t, "perfectConcentration")) {   // a perfectly focused mind does not look over
        H.log(s, { kind: "parley", actor: npc.id, target: t.id, text: `${name(npc)} won't stop talking. ${name(t)} does not even look over (Perfect Concentration).` });
        return "nothing";
      }
      const annoying = has(npc, "annoying"), turns = annoying ? rules.distractRoundsAnnoying : rules.distractRounds;
      t.distracted = { by: npc.id, until: s.round + turns };
      if (annoying) t.nextActionCostAdd = (t.nextActionCostAdd || 0) + rules.annoyingApTax;
      H.log(s, { kind: "parley", actor: npc.id, target: t.id, text: `${name(npc)} won't stop talking. ${name(t)} is distracted and can only target ${name(npc)} for ${turns} turn${turns === 1 ? "" : "s"}${annoying ? `, and their next action costs ${rules.annoyingApTax} more AP` : ""}.`,
        why: [annoying ? "Annoying: distractions land more often and last longer." : "A distraction: deal with the talker first."] });
      return "distract";
    }
    H.log(s, { kind: "parley", actor: npc.id, target: t.id, text: `${name(npc)} tries to talk ${name(t)} down. It doesn't land.` });
    return "nothing";
  }
  function answerOffer(s, a, npc, accept, H) {
    const offer = s.parley?.offers?.[npc?.id];
    if (!validOffer(s, npc, offer) || offer.to !== a.id) return "There's no offer to answer.";
    if (accept && (offer.kind === "pass" || offer.kind === "joinYou")) {
      const changes = dealChanges(s, offer);
      const reason = offer.kind === "joinYou" ? offerLine("joinYouParted", npc) : offerLine(offer.letGo ? "letGoParted" : "parted", npc);
      for (const { sub, delta } of changes) H.Rep.addRep(s, sub, delta, reason);
      H.partWays(s, npc, a, reason);
      return null;
    }
    if (accept) {
      persuade(s, npc, a);
      H.log(s, { kind: "parley", actor: a.id, target: npc.id, text: `${name(a)} accepts. ${name(a)} and ${name(npc)} come to terms. ${outNow(s, npc)}` });
    } else if (fromWinner(offer)) {   // O4c: the offers close, the conversation doesn't
      (s.parley.refused ||= {})[npc.id] = s.round; delete s.parley.offers[npc.id];
      H.log(s, { kind: "parley", actor: a.id, target: npc.id, text: `${name(a)} declines ${name(npc)}'s ${offer.letGo ? "offer" : "invitation"}. ${name(npc)} makes ${name(a)} no more offers this battle, but can still open a battle of minds.` });
    } else {
      lock(s, a.id, npc.id);
      H.log(s, { kind: "parley", actor: a.id, target: npc.id, text: `${name(a)} declines ${name(npc)}'s terms. Talk is closed between them for the rest of the battle.` });
    }
    return null;
  }

  // Can `a` make a hostile move against `t` right now? null = yes; otherwise the reason.
  function blocks(s, a, t) {
    if (!a || !t || a.id === t.id || a.side === t.side) return null;
    if (t.safeConduct && !t.defeated) return t.hired?.kind === "flowerMediator" ? `${name(t)} carries flowers: no one may raise a hand against them.` : `${name(t)} carries a letter of safe conduct: no one may raise a hand against them.`;   // a hired mediator (engine/hires.js)
    if (t.truce && t.truce.until >= s.round && a.side === t.truce.side) return `A truce holds with ${name(t)} until round ${t.truce.until + 1}.`;
    if (a.persuaded) return `${name(a)} has come to terms; they're out of the fight.`;
    if ((a.traits || []).some((tr) => (typeof tr === "string" ? tr : tr?.id) === "illusory")) return `${name(a)} is an illusion, a lure: it makes no hostile moves.`;   // the golden deer (content.js marichaDeer)
    if (standingDown(s, a)) return `${name(a)} has stood down; no hostile moves until round ${a.standDownUntil + 1}.`;   // Mind duel: losing the argument benches you too
    { const meal = (typeof module === "object" && module.exports ? require("../banquet/banquet.js") : globalThis.ConceptCombatBanquet)?.pairBlocks(s, a, t); if (meal) return meal; }   // the Chef's table: an accepted meal is a truce between the guest and the host's side (banquet/banquet.js, spec 5d G1/G4)
    if (bonds()?.naturalPair(a, t)) return `${name(a)} won't raise a hand against ${name(t)}: max friendship.`;   // Bonds: natural friends never fight
    if (t.persuaded) return `${name(t)} has come to terms; the fight with them is over.`;
    const hold = s.parley?.holds?.[`${a.id}>${t.id}`];
    if (hold != null && hold >= s.round) return `${name(t)} talked ${name(a)} down: no hostile moves against them until round ${hold + 1}.`;
    if (a.distracted && a.distracted.until >= s.round && a.distracted.by !== t.id && !s.actors?.[a.distracted.by]?.defeated)
      return `${name(s.actors?.[a.distracted.by])} has ${name(a)}'s attention: they can only target ${name(s.actors?.[a.distracted.by])}.`;
    return null;
  }

  // What the player can do about it right now (menu).
  function options(s, id) {
    const a = s.actors[id], out = { terms: [], offers: [] };
    if (!a || a.defeated) return out;
    for (const t of Object.values(s.actors)) {
      if (t.side === a.side || t.defeated) continue;
      if (has(t, "noMasters")) continue;   // No Masters (Eldritch F6): no terms row is ever offered her
      if (standingDown(s, t) && !t.persuaded && !locked(s, a.id, t.id) && !language(a, t)) {
        const w = willingness(s, t, a), add = listeningAdd(s, a, t);
        const note = [w.note, add ? `Listening: +${Math.round(add * 100)}` : "", standingNote(s, a, t)].filter(Boolean).join("; ");
        out.terms.push({ target: t.id, name: name(t), chance: termsChance(s, a, t), cost: rules.termsCost, off: a.tempo < rules.termsCost || w.unforgiving, note });
      }
      const o = s.parley?.offers?.[t.id];
      if (o?.to === a.id && validOffer(s, t, o)) {
        const option = { from: t.id, name: name(t), kind: o.kind || "standDown" };
        if (o.kind === "pass") { option.help = passHelp(s, t, o); if (o.letGo) option.letGo = true; }
        if (o.kind === "joinYou") option.help = joinHelp(s, t, o);
        if (fromWinner(o)) option.refuseHelp = refuseHelp(t);
        out.offers.push(option);
      }
    }
    return out;
  }
  // Every enemy still standing has come to terms (and at least one did).
  function allPersuaded(units) {
    const left = units.filter((u) => u.side === "enemy" && !u.defeated && !u.notArrived);
    return left.length > 0 && left.every((u) => u.persuaded);
  }

  // Immortal: still knocked out like anyone, but never dies (no kill for Assassinate; the win is non-lethal).
  const isImmortal = (u) => has(u, "immortal") || IMMORTALS.has(u?.character);
  return { rules, COMPANY, COMPANY_BY_RANK, stillFighting, companyMul, useValence, valenceOf, valenceAdd, useStanding, standingAdd, SECRET_ENCOUNTERS, UNREASONABLE_TRAITS, WIN_OVER_THRESHOLD, reasonable, reluctant, winOver, fondHint, PERSUADERS, DUTY, IMMORTALS, isImmortal, speech, language, cannotTalk, willingness, fallenAllies, persuasion, persuasionBreakdown, traitsOf, talkChance, resolveTalk, termsChance, persuade, canTerms, comeToTerms, npcTalkTarget, npcTalkOdds, npcTalk,
    answerOffer, blocks, options, locked, lock, allPersuaded, standingDown, useDealQuote, pruneOffers, recordOffer, talkReady };
});
