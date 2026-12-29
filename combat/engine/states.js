"use strict";
// States (Mala, 2026-10-24; docs/state-kit.md): one table of conditions a unit can be in, read by one resolver.
// The table is C.states in content.js (numbers live in content.js), one row per state, data only:
//
//   { name, text, why, hidden?, group?, cardMod?: "taken" | "dealt" | "both" (a card's row: strongest-wins per unit per direction, never multiplies another card row),
//     gate?:     { blocks: ["all" | "move" | "guard" | "ability" | "ultimate" | "ability:<id>" | "channel:<damageType>"], except?: [abilityId], reason? },
//     clock?:    { counts: "ownerTurns" | "rounds" | "hits" | "manual", n, then?: [effect] },
//     mods?:     [{ on: "taken" | "dealt", family?: damageType | [damageType], mult }],
//     triggers?: [{ on: "hit" | "dealt" | "defeat" | "kill" | "turnStart" | "lethal", if?: { family?, minDamage? }, limit?, do: [effect] }],
//                 // lethal: a blow would defeat the holder; he stays at 1 LF instead and the effects run (once a battle: survive.js)
//     breakers?: [({ hurt: n } | { adjacentTrait: key, side?: "ally" | "foe" } | { ability: id, from?: "ally" | "foe" }
//                 | { present: characterId, side?: "ally" | "foe" } | { moved: true } | { apart: n } | { healed: n }) & { do?: [effect] }],
//                 // present: that character stands on the field; moved: the holder leaves the tile it held when granted;
//                 // apart: whoever granted it is defeated or more than n away; healed: the holder is healed n or more at once
//     offers?:   { ability: id, to: "allies" | "self" },   // while held, the holder's living allies (or, with to: "self", the holder) may use that ability (Remind)
//     advice?:   true | { heed: false },   // advice from whoever granted it: hold back. The AI weighs it by valence (holdBack); heed false: never weighed
//     body?:     { sprite?, traits?: [id], maxLFAdd?, moveAdd?, massive? },   // a form's body; undone exactly when the state ends
//     anySide?:  true,   // Cure (S1): while held, the unit chooses targets with allegiance off (a sibling of the Genjutsu entranced side-swap)
//     unmasks?:  true,   // Cure (S1): while held, the unit's restraint traits (RESTRAINT below) are ignored by hasTrait
//     A trigger's if may carry { cue: true }: it fires only when the instance's stored cue (grant option cue: "flame" | "water" | "question") is met at the holder (cueMet).
//
// A character may list startStates: [id] (content.js characters): granted as the battle opens, before the first turn.
//
// An ability may carry def.states = { grant: [{ id, to: "self" | "target" | "allies", turns?, cue?, thematic?: { characterId: stateId } }], once?: key, unlessHeld?: true, ai?: n | { value, clear?, below? } }: ai = what
// the AI scores it (damage scale) when it would change something ({ value, clear, below }: only while no foe is within clear
// tiles, for an act a blow would break, and only at or under that fraction of max LF, for a rest); thematic: a stronger state for a story partner (Mala's rule 6:
// the ability works on anyone, stronger in its story); "allies": every living unit on the user's side within the ability's
// area radius (or 2), not the user. Hooks: beforeDefeat(s, unit) for lethal triggers, healed(s, unit, n) for healed breakers.
// The AI scores it (damage scale) when it would change something (grant a state not held, or break one its target holds); once = one
// use a turn across every ability sharing the key (a free form switch); unlessHeld = refused when it would grant a state the
// unit already holds. Bodies stay 1x1: a giant is `massive` (no grapple, lift or shove), not a bigger footprint.
//
// An effect is one of a closed menu, so a state never runs code: { healLF: n | { frac } }, { grant: id, to: "self" | "source",
// turns?, byOrigin? }, { remove: id, from: "self" | "source" }, { count: n } (a manual clock moves by n), { log: text },
// { step: "away", tiles: 1 } (Cure: one safe tile away from the state's `by`, no damage), { rally: true } (clears routed), { leave: true, noXp?, reason? } (the holder leaves the battle),
// { scene: { title, line, said? } } (an event card in the battle UI; the log gets the line; `said` names who speaks it, or "source", and without it the card is narration). A grant may carry thematic: { characterId:
// stateId } (rule 6), as ability grants do.
// A unit holds at most one instance of a state (unit.states[id]); a state with a group replaces the others in its group
// (a form, a stance). Hidden states say nothing in the log and show to a side only after that side has Observed the unit.
//
// It rides the hooks the engine already has (the same places Vows and ClassRuntime are consulted) and does nothing for a
// unit that holds no state, so an engine with an empty table plays exactly as before. v1: units only, nothing migrated.
//
//   grant(s, unit, id, { by?, link?, count? }) / remove(s, unit, id, why?)      the two writes (a row may carry clock.max, a cap on count, and refusesGrant: [ids], held states that refuse those grants)
//   refuses(s, a, action) / refusesAbility / refusesKind / blocksAll            gate: apply, the AI, move options
//   damageMods(s, src, tgt, inst, damageType)                                   modifier: { mult, notes } or null
//   afterHit(s, src, tgt, inst, dealt, damageType)                              triggers, hurt breakers, hit clocks
//   turnStart(s, a) / roundEnd(s)                                               clocks, adjacency breakers, turn triggers
//   afterAction(s, a, action)                                                   ability grants (def.states.grant), ability breakers
//   battleStart(s)                                                              startStates, presence breakers
//   aiValue(s, a, cand)                                                         an ability's def.states.ai, or null
//   observed(s, observer, target) / visibleTo(s, unit, side)                    reveal
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).states = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { log } = H;
    const KIND = { move: "move", jump: "move", climb: "move", guard: "guard", stance: "guard", overwatch: "overwatch", ability: "ability", playCard: "card" };   // overwatch: Cure (S1), so a gate can block the Overwatch action type
    const defOf = (id) => { const d = H.C.states?.[id]; return d ? { ...d, id } : null; };
    const live = (u) => !!u && !u.defeated && !u.notArrived;
    const quiet = (def, inst) => !!def.hidden && (def.id === "latent" ? !inst.revealed.includes("player") : !inst.revealed.length);
    const abOf = (id) => (H.ab ? H.ab(id) : H.C.abilities[id]);
    // Walk a unit's held states; a state removed by an earlier step in the walk is skipped.
    const each = (u, fn) => { for (const id of Object.keys(u?.states || {})) { const inst = u.states?.[id], def = defOf(id); if (inst && def) fn(inst, def); } };
    const say = (s, u, def, inst, text, by = null) => { if (!quiet(def, inst)) log(s, { kind: "state", actor: u.id, target: by, text, why: def.why ? [def.why] : [] }); };
    const beside = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1;
    // ── Cure (claude-cure-spec rev 3, S1). The restraint traits a unit can be peeled of or unmasked from, in the order a probe takes them.
    const RESTRAINT = ["honest", "guarded", "stubborn", "proud", "fearful", "impatient", "loyal", "lonely"];
    const holdsFlag = (u, flag) => { let on = false; if (u?.states) each(u, (st, def) => { if (def[flag]) on = true; }); return on; };
    const anySide = (u) => holdsFlag(u, "anySide");       // a held state says: choose targets with allegiance off
    const unmasks = (u) => holdsFlag(u, "unmasks");       // a held state says: restraint traits are ignored
    const traitIgnored = (a, id) => !!a?.traitsOff?.includes(id) || (RESTRAINT.includes(id) && unmasks(a));   // a peeled layer, or an unmasked unit's restraint trait: the one read hasTrait and the AI motives share
    const ANY_SIDE = (u) => `~any:${u.id}`;               // a side no one shares, so every other unit reads as a foe while this unit decides
    const burningAt = (s, x, y) => (s.wild || []).some((m) => m.kind === "brushfire" && !m.done && m.tiles && `${x},${y}` in m.tiles);
    const waterTile = (s, x, y) => H.inside(s, x, y) && !!H.tileAt(s, x, y).tags?.includes("water");
    // A cue is met at the holder: flame = a burning tile within 2, water = a water tile within 1, question = it was probed this round.
    function cueMet(s, u, kind) {
      const near = (r, f) => { for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (f(s, u.x + dx, u.y + dy)) return true; return false; };
      if (kind === "flame") return near(2, burningAt);
      if (kind === "water") return near(1, waterTile);
      if (kind === "question") return u.probedRound === s.round;
      return false;
    }
    const SUGGESTIONS = { hold: "suggestedHold", back: "suggestedBack", guard: "suggestedGuard" };
    const rawTrait = (u, id) => (u.traits || []).some((t) => (typeof t === "string" ? t : t.id) === id);
    const cureRules = (s) => s.rules.cure || H.C.rules.cure;
    const layers = (s, u) => RESTRAINT.filter((id) => rawTrait(u, id)).slice(0, cureRules(s).maxLayers);
    const nextLayer = (s, u) => layers(s, u).find((id) => !u.traitsOff?.includes(id));
    const truce = (s, a, t) => (a.truceWith === t.id && a.truceUntil >= s.round) || (t.truceWith === a.id && t.truceUntil >= s.round);
    const freeQuestion = (a, d) => d.ability === "whoAreYou" && !!a.states?.askable;
    function cureBill(a, m) {
      if (freeQuestion(a, m)) Object.assign(m, { cost: 0, tempoCost: 0, noCharge: true });
      else if (abOf(m.ability)?.cureWholeTurn) Object.assign(m, { tempoCost: Math.max(1, a.tempo), cureWholeTurn: true });
    }
    function cureTarget(s, a, m, t, at, choice) {
      if (!live(t) || t.escaped || t.lf <= 0) return { ok: false, error: "Choose a standing subject." };
      const fail = (error) => ({ ok: false, error });
      const [x, y] = at, ability = m.ability, st = t.states || {};
      if (H.dist(s, a.x, a.y, x, y) > m.range || !H.hasSight(s, a.x, a.y, x, y) || H.Instinct?.hidden(a, t)) return fail("Choose a visible subject in range.");
      if (t.summon || t.beast || t.companion || t.communed || t.clone || t.mirrorOf) return fail("This technique needs a person with their own restraints.");
      const choices = abOf(ability)?.cureChoices;
      if (choices && choice !== undefined && !Object.hasOwn(choices, choice)) return fail("Choose a listed cue or suggestion.");
      const steady = ability === "steadyVoice", free = freeQuestion(a, m);
      if (steady) {
        if (t.side !== a.side || t.unwilling) return fail("Steady Voice needs a willing ally or yourself.");
        if (st.heard || st.fixated || st.unmasked) return fail("That subject cannot accept Steady Voice.");
      } else {
        if (t.side === a.side || t.id === a.id || H.Tourist?.is(t) || truce(s, a, t) || H.Parley?.blocks(s, a, t)) return fail("Choose an opponent outside a truce.");
        if (free && t.boss !== "asker") return fail("This offered question is only for the Asker.");
        if (st.unmasked || st.incapacitated || st.steadied) return fail("That subject refuses the technique in their current state.");
        if (!free && (rawTrait(t, "stoic") || t.primary === "stoicism" || t.secondary === "stoicism")) return fail("Their Stoicism holds.");
        if (ability === "whoAreYou") {
          if (!free && !nextLayer(s, t) && !st.latent) return fail("There is no remaining restraint to probe.");
        } else {
          if (st.spoken) return fail("That subject has already received their instruction for this battle.");
          if (t.primary === "selectivity" || t.secondary === "selectivity") return fail("Their Selectivity filters the instruction.");
          if (ability === "holdTheFlame" && st.fixated) return fail("That subject is already fixated.");
          if (ability !== "holdTheFlame" && !st.fixated) return fail("That subject must first be fixated.");
          if (ability === "quietInstruction" && !t.traitsOff?.length) return fail("Peel a restraint before giving a latent order.");
          if (ability === "hypnoticSuggestion" && ["guarded", "stubborn"].some((id) => H.hasTrait(t, id))) return fail("An intact Guarded or Stubborn restraint refuses.");
        }
      }
      return { ok: true, tiles: [at], targets: [t.id], cureChoice: choice ?? Object.keys(choices || {})[0] };
    }
    function restoreLayer(s, t, id = t.traitsOff?.at(-1)) {
      if (!id || !t.traitsOff?.includes(id)) return null;
      t.traitsOff = t.traitsOff.filter((layer) => layer !== id);
      if (t.curePeelUntil) delete t.curePeelUntil[id];
      if (!t.traitsOff.length) remove(s, t, "curePeeled");
      return id;
    }
    function probe(s, a, t) {
      t.probedRound = s.round;
      observed(s, a, t);
      const layer = nextLayer(s, t);
      if (!layer) return;
      const deck = s.insight?.decks?.[t.id], card = deck?.cards.find((c) => c.kind === "trait" && c.trait === layer);
      if (card && H.Observation && H.insightRules) {
        const bySubject = H.Observation.knowledge(s, a, true);
        const know = (bySubject[t.id] ||= H.insightRules.spawnKnowledge(deck));
        if (!know.revealed.includes(card.id)) {
          know.revealed.push(card.id);
          H.Observation.credit(s, a, t, [card], H.observationH());
        }
      }
      const name = H.insightRules?.data?.traits?.[layer]?.name || layer;
      if (!t.cureGuardedProbe && H.hasTrait(t, "guarded")) {
        t.cureGuardedProbe = true;
        log(s, { kind: "cure", actor: a.id, target: t.id, text: `${t.name} keeps their first restraint. Guarded holds.` });
        return;
      }
      if (layer === "honest" || layer === "loyal") {
        const probes = (t.cureProbes ||= {});
        probes[layer] = (probes[layer] || 0) + 1;
        if (probes[layer] < 2) {
          log(s, { kind: "cure", actor: a.id, target: t.id, text: `${name} holds. It takes another probe.` });
          return;
        }
        delete probes[layer];
      }
      (t.traitsOff ||= []).push(layer);
      (t.curePeelUntil ||= {})[layer] = s.round + cureRules(s).peelRounds - 1;
      if (!t.states?.curePeeled) grant(s, t, "curePeeled", { by: a.id });
      log(s, { kind: "cure", actor: a.id, target: t.id, text: `${t.name}'s ${name} restraint is peeled.` });
    }
    function cureResolve(s, a, inst) {
      const t = s.actors[inst.targets[0]];
      if (!live(t)) return;
      const from = { by: a.id };
      switch (inst.ability) {
        case "whoAreYou": probe(s, a, t); break;
        case "holdTheFlame": grant(s, t, "fixated", from); break;
        case "quietInstruction":
          grant(s, t, "latent", { ...from, cue: inst.cureChoice });
          grant(s, t, "spoken", from);
          break;
        case "hypnoticSuggestion":
          if (grant(s, t, SUGGESTIONS[inst.cureChoice], from)) grant(s, t, "spoken", from);
          break;
        case "steadyVoice": {
          const restored = restoreLayer(s, t);
          delete t.routed;
          grant(s, t, "calm", from);
          grant(s, t, "heard", from);
          if (restored) log(s, { kind: "cure", actor: a.id, target: t.id, text: `${t.name} recovers a peeled restraint.` });
          break;
        }
      }
    }
    function cureAi(s, a, cand) {
      const t = Array.isArray(cand.target) && H.actorAt(s, ...cand.target);
      if (!t || !cureTarget(s, a, H.manifest(s, a, cand.ability), t, cand.target, cand.cureChoice).ok) return 0;
      const basics = H.abilitiesOf(t).map(abOf).filter((x) => x?.tier === "basic" && x.effect === "damage");
      const hit = Math.max(s.rules.strike.potency, ...basics.map((x) => x.potency || 0));
      const near = (u, v) => H.dist(s, u.x, u.y, v.x, v.y);
      const stood = Object.values(s.actors).filter(live);
      switch (cand.ability) {
        case "whoAreYou":
          if (freeQuestion(a, { ability: cand.ability })) return hit;
          if (t.states?.latent?.by === a.id && t.states.latent.cue === "question" && !cueMet(s, t, "question")) return hit + 6;
          return !t.traitsOff?.length && !stood.some((u) => u.side !== a.side && near(a, u) <= 2) ? hit : 0;
        case "holdTheFlame": return t.traitsOff?.length ? hit + 3 : hit * 0.4;
        case "quietInstruction": return cueMet(s, t, cand.cureChoice) || cand.cureChoice === "question" && H.abilitiesOf(a).includes("whoAreYou") ? hit + 6 : 0;
        case "hypnoticSuggestion": {
          const threatened = basics.some((x) => ["line", "routed"].includes(x.delivery)) || stood.some((u) => u.side === a.side && near(u, t) <= 3);
          if (!threatened) return 0;
          if (cand.cureChoice === "back") return near(a, t) === 1 && safeStep(s, t, a) ? hit + 1 : 0;
          if (cand.cureChoice === "guard") return stood.some((u) => u.side === a.side && u.id !== a.id && near(u, t) <= 2) ? hit + 2 : 0;
          return hit;
        }
        case "steadyVoice": return t.routed ? hit + 3 : t.traitsOff?.length ? hit : 0;
        default: return 0;
      }
    }
    // A trace belongs to its reader. It never replaces the true installer link on the subject.
    const heldTrace = (u) => {
      const trace = u?.states?.detectiveMarkTrace || u?.states?.markTrace;
      return trace?.reader === u?.id ? trace : null;
    };
    const traceState = (id) => id === "markTrace" || id === "detectiveMarkTrace";
    function tracePoint(s, a, u, range = Infinity) {
      if (!live(u) || u.escaped || H.Instinct?.hidden(a, u)) return null;
      if (a.side !== u.side && H.Stealth?.concealed(u) && !H.Stealth.markerEats(s, u) &&
          !H.ClassRuntime?.Martial?.seesHidden?.(a) && !(H.hasTrait(a, "gyoEyes") && H.dist(s, a.x, a.y, u.x, u.y) <= 3) && !(H.hasTrait(a, "nightSighted") && H.isNight?.(s) && H.dist(s, a.x, a.y, u.x, u.y) <= 3)) return null;
      return H.footprint(u).find(([x, y]) => H.dist(s, a.x, a.y, x, y) <= range &&
        H.astralSameRegion(s, a.x, a.y, x, y) && H.dreamCanReach(s, a, { ability: "theMarkAnswers", delivery: "signal" }, x, y) &&
        H.hasSight(s, a.x, a.y, x, y)) || null;
    }
    function traceTarget(s, a, m, at) {
      const t = H.actorAt(s, ...at);
      const aim = t?.states?.marked?.by && tracePoint(s, a, t, m.range);
      if (!aim) return { ok: false, error: "Choose a visible marked unit in range." };
      return { ok: true, aim, tiles: [aim], targets: [t.id] };
    }
    function updateTrace(s, a, trace) {
      const subject = tracePoint(s, a, s.actors[trace.link]), installer = tracePoint(s, a, s.actors[trace.by]);
      if (subject) trace.subjectAt = subject;
      if (installer) trace.installerAt = installer;
    }
    function traceResolve(s, a, inst) {
      const t = s.actors[inst.targets[0]], installer = t?.states?.marked?.by;
      if (!installer) return;
      const id = a.character === "detective" ? "detectiveMarkTrace" : "markTrace";
      const trace = grant(s, a, id, { by: installer, link: t.id });
      if (!trace) return;
      trace.reader = a.id;
      trace.installerName = s.actors[installer]?.name || "Installer unavailable";
      updateTrace(s, a, trace);
      if (a.side === "player") log(s, { kind: "markTrace", actor: a.id, target: t.id, tiles: [trace.subjectAt].filter(Boolean),
        text: `${a.name} traces ${t.name}'s mark to ${trace.installerName}.` });
    }
    function refreshMarkTraces(s) {
      for (const a of Object.values(s.actors)) {
        const trace = heldTrace(a);
        if (trace && live(a) && !a.escaped) updateTrace(s, a, trace);
      }
    }
    function markTrace(s, id) {
      const a = s.actors[id], trace = heldTrace(a);
      if (!trace || !live(a) || a.escaped || s.outcome) return null;
      const subject = tracePoint(s, a, s.actors[trace.link]), installer = tracePoint(s, a, s.actors[trace.by]);
      return { subject: trace.link, installer: trace.installerName,
        from: subject || trace.subjectAt || null, to: installer || trace.installerAt || null,
        grey: !(subject && installer), detective: trace.id === "detectiveMarkTrace", turns: trace.count };
    }
    // One tile directly away from `from`, only onto a tile that is open, not burning, not a trap, not a drop and not water that blocks moves.
    // Its own small resolver: forced movement (resolve.js knock) charges slam and fall damage, which a harmless compel must not do.
    function safeStep(s, u, from) {
      const sx = Math.sign(u.x - from.x), sy = Math.sign(u.y - from.y); if (!sx && !sy) return null;
      const x = u.x + sx, y = u.y + sy;
      if (!H.inside(s, x, y) || H.actorAt(s, x, y) || H.barrierAt?.(s, x, y)) return null;
      const tile = H.tileAt(s, x, y);
      if (tile.blocksMove || (tile.hazard || 0) > 0 || burningAt(s, x, y)) return null;
      if (s.terrainEffects?.length && H.KaijuMoves?.larvaeAt(s, { x, y, size: u.size })) return null;
      if ((s.traps || []).some((tp) => !tp.spent && tp.x === x && tp.y === y)) return null;
      if ((s.arena.objects || []).some((o) => o.x === x && o.y === y && o.blocksMove)) return null;
      if (H.heightAt(s, x, y) < H.heightAt(s, u.x, u.y)) return null;
      return [x, y];
    }

    // ── Body: what a form changes about the unit itself. Saved on the instance and undone exactly on removal (a trait the unit
    // already had stays; lf scales as a learned form's does). Deltas are added and taken back, so two sources never clobber.
    const tid = (t) => (typeof t === "string" ? t : t?.id);
    function applyBody(unit, def, inst) {
      const b = def.body; if (!b) return;
      const prior = (inst.prior = {});
      if (b.sprite) { const look = unit.form?.own || unit; prior.sprite = look.sprite ?? null; look.sprite = b.sprite; }   // own: the person inside the Somatic Colossus, whose look comes back when it goes
      if (b.traits) { prior.traits = b.traits.filter((id) => !(unit.traits || []).some((t) => tid(t) === id)); unit.traits = [...(unit.traits || []), ...prior.traits]; }
      if (b.maxLFAdd) { prior.maxLFAdd = b.maxLFAdd; unit.maxLF += b.maxLFAdd; unit.lf += b.maxLFAdd; }
      if (b.moveAdd) { prior.moveAdd = b.moveAdd; (unit.passives ||= {}).moveBudgetAdd = (unit.passives.moveBudgetAdd || 0) + b.moveAdd; }
      if (b.massive != null) { prior.massive = !!unit.massive; unit.massive = !!b.massive; }
    }
    function revertBody(unit, inst) {
      const p = inst?.prior; if (!p) return;
      if ("sprite" in p) { const look = unit.form?.own || unit; if (p.sprite == null) delete look.sprite; else look.sprite = p.sprite; }
      if (p.traits?.length) unit.traits = (unit.traits || []).filter((t) => !p.traits.includes(tid(t)));
      if (p.maxLFAdd) { unit.maxLF -= p.maxLFAdd; unit.lf = Math.max(1, Math.min(unit.lf, unit.maxLF)); }
      if (p.moveAdd && unit.passives) { const left = (unit.passives.moveBudgetAdd || 0) - p.moveAdd; if (left) unit.passives.moveBudgetAdd = left; else delete unit.passives.moveBudgetAdd; }
      if ("massive" in p) unit.massive = p.massive;
    }

    // ── Treasure Hunter (TH1, cursor-treasure-hunter-spec; Mala 2026-11-15: his own flag and his own sprites per form). Stepping onto a
    // pickup turns him gold: the item leaves the field and he carries it as treasure (state relicGold: x0.25 taken, the golden-relic-hunter
    // sprite). Each find does it once a battle (unit.relicUsed holds findKey), and no more than rules.treasureHunter.goldFormsPerBattle times in
    // all; a second pickup while gold, or a used find, is an ordinary pickup (returns false and the caller collects it as usual).
    // TD1 (claude-treasure-dig-spec; R-20261205-67): he makes his own finds. A keepsake is a real item with its own `find` key; a seized relic
    // is a pickup with a `relic` ({ of, key, value }: whose status, which, and the status itself), which nobody can pocket (pickups.js collect).
    const isHunter = (u) => u?.character === "treasure_hunter";
    const findKey = (q) => q.find || q.item;
    const findName = (q) => q.name || H.pickupRules?.sources?.[q.item]?.name || H.accountItems?.consumables?.[q.item]?.name || q.item;
    const goldSpent = (s, u) => (u.relicGolds || 0) >= (TH(s).goldFormsPerBattle ?? 3);
    // Can this pickup still turn him gold? (engine/ai.js Gold Fever and huntAi ask too.)
    const unusedGoldFind = (s, u, q) => !goldSpent(s, u) && !(u.relicUsed || []).includes(findKey(q));
    const goldFind = (s, u, q) => !benefitsLocked(s, u) && unusedGoldFind(s, u, q);
    const goldHere = (s, unit) => isHunter(unit) && !unit.states?.relicGold && defOf("relicGold") &&
      (s.arena?.pickups || []).find((q) => q.x === unit.x && q.y === unit.y && unusedGoldFind(s, unit, q));
    const goldBlockedHere = (s, unit) => isHunter(unit) && benefitsLocked(s, unit) && !!goldHere(s, unit);
    function relicClaim(s, unit) {
      if (!live(unit)) return false;
      relicReclaim(s, unit);
      const pk = goldHere(s, unit);
      if (!pk) return false;
      // A refusal has handled this step. Leave even a pocketable find here instead of falling through to syncPickup.
      const inst = grant(s, unit, "relicGold", { by: unit.id });
      if (!inst) return true;
      s.arena = { ...s.arena, pickups: s.arena.pickups.filter((q) => q !== pk) };
      (unit.relicUsed ||= []).push(findKey(pk));
      unit.relicGolds = (unit.relicGolds || 0) + 1;   // how many times he has gone gold this battle (the cap above; TH1b's termination test counts it too)
      inst.treasure = pk.item;
      if (pk.find) inst.find = pk.find;
      if (pk.name) inst.treasureName = pk.name;
      if (pk.relic) inst.relic = pk.relic;
      log(s, { kind: "pickup", actor: unit.id, item: pk.item, tiles: [[unit.x, unit.y]], text: `${unit.name} seizes ${findName(pk)}: gold spreads over him, and the next blow cracks it.` });
      H.Inspiration?.gain?.(s, unit, 1, `${unit.name} has the treasure in his hands: +1 Inspiration.`);
      return true;
    }
    // An open tile beside a unit for something that falls there (its own tile if none is open).
    function openBeside(s, holder) {
      const taken = (x, y) => (s.arena.pickups || []).some((q) => q.x === x && q.y === y);
      return [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dx, dy]) => [holder.x + dx, holder.y + dy]).find(([x, y]) => {
        if (!H.inside(s, x, y) || H.actorAt(s, x, y) || taken(x, y)) return false;
        const tile = H.tileAt(s, x, y);
        return !tile.blocksMove && !((s.arena.objects || []).some((o) => o.x === x && o.y === y && o.blocksMove));
      }) || [holder.x, holder.y];
    }
    // Put a find on the field for `hunter` (Finder's Keepers reads s.relicDrops: whose treasure it was).
    function layFind(s, hunter, at, find) {
      const id = `i${Math.max(0, ...(s.arena.pickups || []).map((q) => +String(q.id).slice(1) || 0)) + 1}`;
      s.arena = { ...s.arena, pickups: [...(s.arena.pickups || []), { id, ...find, x: at[0], y: at[1], droppedBy: hunter.id }] };
      (s.relicDrops ||= {})[id] = hunter.id;
    }
    // The breaking blow still landed at x0.25; now the treasure drops on an open tile beside him (his own tile if none is open).
    function dropTreasure(s, holder, inst) {
      const item = inst?.treasure; if (!item) return;
      holder.relicBrokeRound = s.round;   // Pack Strong (resolve.js knock) reads this: the blow that cracked the gold still meets the knock at 1 tile less
      if (inst.relic && relicOver(s, inst.relic)) { log(s, { kind: "drop", actor: holder.id, item, text: `${holder.name}'s gold cracks: the seized relic he carried has run out, and nothing falls.` }); return; }
      const open = openBeside(s, holder);
      layFind(s, holder, open, { item, ...(inst.find ? { find: inst.find } : {}), ...(inst.treasureName ? { name: inst.treasureName } : {}), ...(inst.relic ? { relic: inst.relic } : {}) });
      log(s, { kind: "drop", actor: holder.id, item, tiles: [open], text: `${holder.name}'s gold cracks: the treasure drops at (${open.join(",")}).` });
    }
    // Chandrahasa in his hands (afterHit asks after every blow that took LF): the first time it wounds each foe, once a battle, a keepsake falls
    // beside them: the first consumable they carry, else a trinket on its own seeded roll (no other roll moves).
    function cutKeepsake(s, src, tgt, inst) {
      if (s.preview || inst?.ability !== "chandrahasa" || !isHunter(src) || !tgt || tgt.side === src.side || s.actors[tgt.id] !== tgt || tgt.keepsakeCut) return;
      tgt.keepsakeCut = true;
      const defs = H.accountItems?.consumables || {}, held = (tgt.inventory || []).findIndex((id) => defs[id] && !defs[id].outsideBattle), trinkets = TH(s).trinkets || [];
      let item;
      if (held >= 0) { item = tgt.inventory[held]; tgt.inventory = tgt.inventory.filter((_, i) => i !== held); }
      else item = trinkets[Math.floor(H.seededChance(`${s.seed}:keepsake:${tgt.id}`) * trinkets.length)];
      if (!item) return;
      const at = openBeside(s, tgt), find = { item, find: `keepsake:${tgt.id}` };
      layFind(s, src, at, find);
      log(s, { kind: "drop", actor: src.id, target: tgt.id, item, tiles: [at], text: `${src.name} cuts a keepsake loose from ${tgt.name}: ${findName(find)} falls at (${at.join(",")}).`,
        why: ["Chandrahasa, in the Treasure Hunter's hands: the first time it wounds each foe, once a battle. Anyone can take it."] });
    }
    // Seize in his hands (class-runtime.js maidRemove, the moment the status is stripped): it falls on the owner's own tile (beside them if
    // something lies there already). `value` is kept as it was: its deadlines are turn numbers, so the turns left come back with it.
    const statusWords = (key, value) => String(value?.label || key).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    function seizeRelic(s, src, tgt, inst, key, value) {
      if (s.preview || inst?.ability !== "seize" || !isHunter(src) || !tgt || tgt.side === src.side || s.actors[tgt.id] !== tgt) return;
      const lying = (s.arena.pickups || []).some((q) => q.x === tgt.x && q.y === tgt.y), at = lying ? openBeside(s, tgt) : [tgt.x, tgt.y];
      const words = statusWords(key, value);
      layFind(s, src, at, { item: "seizedRelic", name: `${tgt.name}'s ${words}`, find: `seized:${++s.seq}`, relic: { of: tgt.id, key, value, turn: tgt.ownerTurns || 0, round: s.round, ...(value?.flow && !tgt.flowOn && !tgt.form?.golden ? { afterFlow: true } : {}) } });
      log(s, { kind: "drop", actor: src.id, target: tgt.id, item: "seizedRelic", tiles: [at], text: `${tgt.name}'s ${words} falls at (${at.join(",")}) as a relic: ${tgt.name} can step back onto it to take it back while it lasts.`,
        why: [`Seize, in the Treasure Hunter's hands: the relic lasts as long as the status would have (${TH(s).relicRounds ?? 3} rounds if it has no set end), and goes if ${tgt.name} falls; he can claim it to turn gold.`] });
    }
    // Has the status inside a relic run out? The same clocks turns.js and conditions.js read: its granter's turns (expiresAt; entangled counts the holder's), the holder's
    // (until, forTurn), rounds (untilRound, expiresRound), or a count that drops once on each of the holder's turns (turnsLeft: poison). Those that end without writing down when
    // come first: a stun is spent as its holder's next turn begins, a tuning goes as its singer's does, Flow's ward leaves with Flow, rage cools, a recovery reaches its last stage. Anything else (a stance, an oath) lasts three rounds.
    // These write `until` as a round, not as a turn of the holder's: cards.js, chef.js, class-runtime.js, banquet.js, hyper.js, kaipo.js, guests.js.
    const BY_ROUND = ["standIn", "listening", "guestRight", "referent", "holdFire", "denounced", "teaBreach", "hospitalityRejected", "exhausted", "sit", "forestCover", "mossMuffle", "moonExpose"];
    const turnsPast = (s, relic) => (s.actors[relic.of]?.ownerTurns || 0) - relic.turn;
    function relicOver(s, relic) {
      const v = relic.value, unwritten = () => s.round - relic.round >= (TH(s).relicRounds ?? 3);   // no end the relic can read: three rounds, and no more (R-20261224-109, -119)
      if (!s.actors[relic.of] || s.actors[relic.of].defeated) return true;   // it goes with the fighter it was taken from (R-20261224-119)
      if (!v || typeof v !== "object") return unwritten();
      const holder = s.actors[relic.of], turns = holder?.ownerTurns || 0;
      if (relic.key === "stun") return turnsPast(s, relic) >= 1;
      if (relic.key === "inTune") { const singer = s.actors[v.source]; return !singer || singer.defeated || (singer.ownerTurns || 0) > v.sourceTurn; }
      if (relic.key === "rage") { const past = s.round - (v.lastHurt ?? v.since); return past > 2 || (past === 2 && s.order.indexOf(relic.of) <= s.turnIndex); }   // cools as their turn starts, a full round after the last hurt
      if (relic.key === "recovery") return v.stage + turnsPast(s, relic) >= 3;   // a stage at each of their turns; the third is the last
      if (v.flow && !relic.afterFlow) return !holder?.flowOn && !holder?.form?.golden;
      if (relic.key === "soothed") return turns > v.throughTurn || (turns === v.throughTurn && s.order[s.turnIndex] !== relic.of);
      if (relic.key === "care") return turns > v.turn;
      if (BY_ROUND.includes(relic.key) && v.until != null) return relic.key === "exhausted" ? s.round >= v.until : s.round > v.until;   // exhausted is over as its round starts (hyper.js)
      const clock = relic.key !== "entangled" && s.actors[v.owner] || holder;
      if (clock !== holder && clock.defeated) return true;   // a fallen granter's statuses go with them (damage.js releaseOwnedStatuses)
      if (v.expiresAt != null) return relic.key === "entangled" ? (clock?.ownerTurns || 0) > v.expiresAt : (clock?.ownerTurns || 0) >= v.expiresAt;
      if (v.until != null) return (holder?.ownerTurns || 0) > v.until;
      if (v.untilTurn != null) return (clock?.ownerTurns || 0) > v.untilTurn;   // a held fire (its holder's), Conserved Joint (its granter's)
      if (v.forTurn != null) return (holder?.ownerTurns || 0) > v.forTurn;
      if (v.untilRound != null) return s.round > v.untilRound;
      if (v.turnsLeft != null) return turnsPast(s, relic) >= v.turnsLeft;
      if (v.expiresRound != null) return s.round >= v.expiresRound;
      return unwritten();
    }
    // Has a status a fighter still carries already run out? The same clocks, as if it fell as a relic this moment. Flow's ward is the exception: on its
    // holder it outlasts the flow and still absorbs damage (turns.js). Taken then, its relic has no end to read and lasts three rounds.
    function statusOver(s, u, key, value) { return !!s.actors[u.id] && !value?.flow && relicOver(s, { of: u.id, key, value, turn: u.ownerTurns || 0, round: s.round }); }
    function relicSweep(s) {
      const gone = (s.arena?.pickups || []).filter((q) => q.relic && relicOver(s, q.relic)); if (!gone.length) return;
      s.arena = { ...s.arena, pickups: s.arena.pickups.filter((q) => !gone.includes(q)) };
      for (const q of gone) { delete s.relicDrops?.[q.id]; log(s, { kind: "expire", item: q.item, tiles: [[q.x, q.y]], text: `The relic at (${q.x},${q.y}) crumbles: ${findName(q)} has run out.` }); }
    }
    // The owner steps back onto it: the status returns as it was. Refused (and left lying) while they hold that status again.
    function relicReclaim(s, unit) {
      const q = (s.arena?.pickups || []).find((p) => p.relic?.of === unit.id && p.x === unit.x && p.y === unit.y);
      if (!q || relicOver(s, q.relic) || unit.status?.[q.relic.key]) return;
      s.arena = { ...s.arena, pickups: s.arena.pickups.filter((p) => p !== q) };
      const v = q.relic.value;
      (unit.status ||= {})[q.relic.key] = v?.turnsLeft == null && q.relic.key !== "recovery" ? v
        : { ...v, ...(v.turnsLeft != null ? { turnsLeft: v.turnsLeft - turnsPast(s, q.relic) } : {}), ...(q.relic.key === "recovery" ? { stage: v.stage + turnsPast(s, q.relic) } : {}) };   // the stages that passed are gone, and what they would have healed
      log(s, { kind: "pickup", actor: unit.id, item: q.item, tiles: [[unit.x, unit.y]], text: `${unit.name} steps back onto the relic and takes back the ${statusWords(q.relic.key, q.relic.value)}.` });
      H.scenarioPickup?.(s, unit, { event: { kind: "reclaim", id: q.id } });
    }

    // ── Treasure Hunter TH1b (cursor-treasure-hunter-spec section 1; R-20261115-26): the Survey mark on a pickup, Idol Claim, Relic Path, Second Claim
    // and Sun Ward's gate and prime. Numbers: content.js rules.treasureHunter and the four ability rows. Nothing here is a new store of its own:
    // a mark is a field on the pickup plus a once discount in the movement-money list (conditions.js status.moveMods), the free step is one waived
    // move in that list, a Relic Path is a terrainEffects row, and Second Claim edits the used-item list relicClaim reads.
    const TH = (s) => s.rules?.treasureHunter || H.C.rules?.treasureHunter || {};
    const pickupsOf = (s) => s.arena?.pickups || [];
    const far = (s, a, q) => H.dist(s, a.x, a.y, q.x, q.y);
    const nearestFirst = (s, a) => (p, q) => far(s, a, p) - far(s, a, q) || String(p.id).localeCompare(String(q.id));
    const isCompass = (m) => typeof m?.id === "string" && m.id.startsWith("compass:");
    // The Survey mark ("cash the compass"): the pickup is surveyed by him, and his next move that ends on its tile costs compassApOff less AP.
    function compassMark(s, a, pk) {
      s.arena = { ...s.arena, pickups: s.arena.pickups.map((q) => (q === pk ? { ...q, surveyedBy: a.id } : q)) };
      ((a.status ||= {}).moveMods ||= []).push({ id: `compass:${pk.id}`, kind: "discount", amount: TH(s).compassApOff ?? 10, once: true, if: { nearTile: [pk.x, pk.y], within: 0 }, label: "the compass mark" });
    }
    // A mark whose pickup is gone (taken by anyone, or its id handed to a later drop on another tile) takes its discount with it.
    function compassSweep(s) {
      for (const u of Object.values(s.actors || {})) {
        const mods = u.status?.moveMods; if (!mods || !mods.some(isCompass)) continue;
        u.status.moveMods = mods.filter((m) => !isCompass(m) || (live(u) && pickupsOf(s).some((q) => `compass:${q.id}` === m.id && q.surveyedBy === u.id && q.x === m.if.nearTile[0] && q.y === m.if.nearTile[1])));
      }
    }
    // His Survey also reads the loot (resolve.js survey calls this first): the nearest pickup within survey range that nobody has surveyed takes his mark.
    function huntSurvey(s, a) {
      if (!isHunter(a) || !live(a)) return false;
      const R = H.C.concepts?.discovery?.finds?.surveyRange ?? 4;
      const pk = pickupsOf(s).filter((q) => !q.surveyedBy && far(s, a, q) <= R).sort(nearestFirst(s, a))[0];
      if (!pk) return false;
      compassMark(s, a, pk);
      log(s, { kind: "effect", actor: a.id, tiles: [[pk.x, pk.y]], text: `${a.name}'s compass settles on ${findName(pk)} at (${pk.x},${pk.y}).`,
        why: [`Surveyed loot: his next move that ends on that tile costs ${TH(s).compassApOff ?? 10} AP less (never under the move floor), once.`] });
      return true;
    }
    function idolClaim(s, a, inst) {
      const R = inst.area?.radius ?? 4, steps = TH(s).idolStepTiles ?? 3;
      const fresh = pickupsOf(s).filter((q) => !q.surveyedBy && far(s, a, q) <= R);
      for (const pk of fresh) compassMark(s, a, pk);
      const mine = pickupsOf(s).filter((q) => q.surveyedBy === a.id && far(s, a, q) <= R).sort(nearestFirst(s, a))[0];
      if (mine) {
        a.status.moveMods = (a.status.moveMods || []).filter((m) => m.id !== "idolStep");
        a.status.moveMods.push({ id: "idolStep", kind: "waive", once: true, untilRound: s.round, if: { nearerTo: [mine.x, mine.y], maxSteps: steps }, label: "Idol Claim's free step" });
      }
      log(s, { kind: "effect", actor: a.id, ability: inst.ability, tiles: fresh.map((q) => [q.x, q.y]),
        text: !fresh.length && !mine ? `${a.name} claims the room, and finds no loot within ${R} to put his name on.`
          : `${a.name} claims ${fresh.length} pickup${fresh.length === 1 ? "" : "s"} within ${R}${mine ? `; one move this round of up to ${steps} tile${steps === 1 ? "" : "s"} toward (${mine.x},${mine.y}) costs no AP` : ""}.`,
        why: ["Idol Claim: every pickup in reach that nobody had surveyed is surveyed by him (a cheaper move onto each, once).", ...(mine ? ["The free step is one move that ends nearer the nearest pickup he has surveyed; it is gone at the end of the round."] : [])] });
    }
    // Relic Path: the tiles a path of `max` steps can reach from him. It runs over open ground only (no blocked tile, wall or unit, no drop of 2
    // or more), whatever the ground costs and however high it climbs. Returns the breadth-first tree; relicRoute reads one path out of it.
    const tk = (x, y) => `${x},${y}`;
    function relicReach(s, a, max) {
      const prev = new Map([[tk(a.x, a.y), null]]); let edge = [[a.x, a.y]];
      const open = (x, y, fx, fy) => { if (!H.inside(s, x, y) || (H.dreamSame && !H.dreamSame(s, fx, fy, x, y)) || H.tileAt(s, x, y).blocksMove || H.actorAt(s, x, y) || H.unitAt?.(s, x, y)) return false;
        const b = H.barrierAt(s, x, y); return !(b && !b.passable) && H.heightAt(s, fx, fy) - H.heightAt(s, x, y) < 2; };
      for (let n = 0; n < max && edge.length; n++) { const next = [];
        for (const [x, y] of edge) for (const [dx, dy] of H.DIRS) { const nx = x + dx, ny = y + dy; if (prev.has(tk(nx, ny)) || !open(nx, ny, x, y)) continue; prev.set(tk(nx, ny), [x, y]); next.push([nx, ny]); }
        edge = next; }
      return prev;
    }
    function relicRoute(reach, a, tx, ty) {
      if (!reach.has(tk(tx, ty)) || (tx === a.x && ty === a.y)) return null;
      const out = []; for (let cur = [tx, ty]; cur && !(cur[0] === a.x && cur[1] === a.y); cur = reach.get(tk(cur[0], cur[1]))) out.unshift(cur);
      return out;
    }
    const relicPathOf = (s, a) => (s.terrainEffects || []).find((e) => e.kind === "relicPath" && e.owner === a.id && (a.ownerTurns || 0) < e.expiresAt) || null;
    // actions.js stepCost asks this for every step of the mover's own pathing: a tile of his own live path costs him 1 move point.
    function relicPathAt(s, mover, x, y) {
      if (!mover || !s.terrainEffects?.length) return false;
      const e = relicPathOf(s, mover); return !!e && e.tiles.some((t) => t[0] === x && t[1] === y);
    }
    // targeting.js asks this for the three techniques (effect "treasureHunt") before anything is paid; null hands a self-cast back to the usual rule.
    function huntTarget(s, a, m, tx, ty) {
      const fail = (error) => ({ ok: false, error }), hunt = abOf(m.ability)?.hunt;
      if (hunt === "secondClaim") {
        if (!(a.relicUsed || []).length) return fail("Second Claim needs an item that already turned you gold this battle.");
        if (goldSpent(s, a)) return fail(`You have turned gold ${a.relicGolds} times: that is all this battle allows.`);
        if ((a.secondClaims || 0) >= (TH(s).secondClaimsPerBattle ?? 1)) return fail("Second Claim is spent for this battle.");
        return null;
      }
      if (hunt !== "relicPath") return null;
      if (tx == null || !H.inside(s, tx, ty)) return fail("Choose the tile the path ends on.");
      if (relicPathOf(s, a)) return fail("A Relic Path is already laid: walk it first.");
      const reach = relicReach(s, a, m.range), route = relicRoute(reach, a, tx, ty);
      if (!route) return fail(`No path of ${m.range} tiles over open ground ends there.`);
      if (pickupsOf(s).some((q) => reach.has(tk(q.x, q.y))) && !pickupsOf(s).some((q) => q.x === tx && q.y === ty)) return fail("A pickup is within the path's reach: the path must end on one.");
      return { ok: true, tiles: route, targets: [] };
    }
    function secondClaim(s, a, inst) {
      const used = a.relicUsed || [];
      if (!used.length || (a.secondClaims || 0) >= (TH(s).secondClaimsPerBattle ?? 1)) { log(s, { kind: "effect", actor: a.id, ability: inst.ability, text: `${a.name} has nothing to claim a second time.` }); return; }
      const lying = pickupsOf(s).filter((q) => used.includes(findKey(q))).sort(nearestFirst(s, a))[0];
      const item = lying ? findKey(lying) : used[used.length - 1];
      a.relicUsed = used.filter((id) => id !== item);
      a.secondClaims = (a.secondClaims || 0) + 1;
      log(s, { kind: "effect", actor: a.id, ability: inst.ability, item, tiles: lying ? [[lying.x, lying.y]] : [], text: `${a.name} stakes a second claim: ${lying ? findName(lying) : item.startsWith("keepsake:") ? "the keepsake" : item.startsWith("seized:") ? "the seized relic" : findName({ item })} can turn him gold once more.`,
        why: ["Second Claim: one item he has already used is eligible again, once a battle. He is still gold with one treasure at a time."] });
    }
    // resolve.js hands the three techniques here once the cast is committed (after an announced window closes).
    function huntResolve(s, a, inst) {
      const hunt = abOf(inst.ability)?.hunt;
      if (hunt === "idolClaim") return idolClaim(s, a, inst);
      if (hunt === "secondClaim") return secondClaim(s, a, inst);
      if (hunt !== "relicPath") return;
      const tiles = (inst.tiles || []).map((t) => [t[0], t[1]]), end = tiles[tiles.length - 1];
      s.terrainEffects = (s.terrainEffects || []).filter((e) => !(e.kind === "relicPath" && e.owner === a.id));
      s.terrainEffects.push({ id: `relicPath-${a.id}-${s.round}`, kind: "relicPath", label: "Relic Path", owner: a.id, side: a.side, tiles, expiresAt: (a.ownerTurns || 0) + (TH(s).relicPathTurns ?? 2) });
      log(s, { kind: "effect", actor: a.id, ability: inst.ability, tiles, text: `${a.name} finds the old road: a path of ${tiles.length} tile${tiles.length === 1 ? "" : "s"} to (${end[0]},${end[1]}) that only he can walk.`,
        why: ["Relic Path: for his next move every tile of it costs him 1 move point, climbs included. His next move spends it, walked or not."] });
    }
    // Sun Ward (window.js): offered in his base form only, never over a ward he holds; whole when the shooter stands on a tile his own live rumor names.
    const sunWardOpen = (s, d) => { const w = d?.status?.ward; return !!d && !d.states?.relicGold && !(w && (w.expiresAt == null || w.expiresAt > (d.ownerTurns || 0))); };
    function sunWardPrimed(s, d, attack) {
      const atk = s.actors[attack?.owner];
      return !!atk && (s.rumors || []).some((r) => typeof r.id === "string" && r.id.startsWith(`rumor-${d.id}-`) && r.expiresRound > s.round && r.tile[0] === atk.x && r.tile[1] === atk.y);
    }
    // The AI's price for each (damage scale; rules.treasureHunter.ai). null: not ours, the scorer goes on as usual. The pull is Gold Fever's
    // (the spec lists these under the trait, and traits drive behaviour): a hunter without the trait surveys and casts as any Discovery holder would.
    function huntAi(s, a, cand) {
      const d = abOf(cand.ability), T = TH(s).ai || {}, used = a.relicUsed || [], fever = isHunter(a) && !!H.hasTrait?.(a, "goldFever");
      const wanted = (q) => goldFind(s, a, q);   // loot that can still turn him gold
      if (d?.effect === "survey") {
        if (!fever || a.states?.relicGold) return null;
        const R = H.C.concepts?.discovery?.finds?.surveyRange ?? 4;
        return pickupsOf(s).some((q) => !q.surveyedBy && wanted(q) && far(s, a, q) <= R) ? (T.survey ?? 6) : null;
      }
      const hunt = d?.hunt; if (!hunt) return null;
      if (!fever || a.states?.relicGold) return 0;   // the techniques work for anyone who holds them; only a hunter with the fever, out of his gold, has a reason to
      if (hunt === "idolClaim") {
        const n = pickupsOf(s).filter((q) => !q.surveyedBy && wanted(q) && far(s, a, q) <= (d.area?.radius ?? 4)).length;
        return n >= 2 ? Math.min(T.idolClaimCap ?? 12, n * (T.idolClaimPerPickup ?? 5)) : 0;
      }
      if (hunt === "relicPath") {   // only to loot he could not simply walk to this turn
        const [tx, ty] = Array.isArray(cand.target) ? cand.target : [];
        const pk = pickupsOf(s).find((q) => q.x === tx && q.y === ty);
        if (!pk || !wanted(pk)) return 0;
        return (H.moveOptions?.(s, a.id) || []).some((o) => o.to[0] === tx && o.to[1] === ty) ? 0 : (T.relicPath ?? 6);
      }
      if (hunt === "secondClaim") {   // when the only loot left is loot he has used, and some of it lies near
        if (!used.length || goldSpent(s, a) || (a.secondClaims || 0) >= (TH(s).secondClaimsPerBattle ?? 1) || pickupsOf(s).some(wanted)) return 0;
        return pickupsOf(s).some((q) => far(s, a, q) <= (T.nearTiles ?? 6)) ? (T.secondClaim ?? 5) : 0;
      }
      return 0;
    }

    // ── Paradox FR1a (claude-formal-rabbit-spec): Contradiction. A benefited effect is a held state granted by the
    // holder's own side (or self); a burdened effect one granted by a foe; a state with no granter is neither
    // (spec-silent reading, see the shelf NOTE). Two Doors flips one benefited effect: its damage mults invert
    // (the FR1a rework answering Dolphin AD's pass-1 LIES; no RULINGS row) and it counts as burdened, for the holder's next full turn.
    // Stacks ride the contradiction instance's count (rules.paradox.stackCap). 1 ΦF prices at 0.3 damage-scale
    // (rules.aiLedger reserve) for the horn math.
    const PAR = (s) => s.rules?.paradox || H.C.rules?.paradox || {};
    const paradoxCap = (s) => PAR(s).stackCap ?? 3;
    const paradoxEquipped = (u) => !!u && !u.defeated && (u.primary === "paradox" || u.secondary === "paradox");
    const granterSide = (s, u, inst) => { const g = inst?.by ? s.actors[inst.by] : null; return g ? g.side : null; };
    const flippedNow = (inst) => inst?.paradoxFlipTurns != null;
    const flipMult = (inst, mult) => (flippedNow(inst) && mult ? 1 / mult : mult);
    const isBenefited = (s, u, id) => {
      if (id === "contradiction") return false;
      const inst = u.states?.[id]; if (!inst) return false;
      if (flippedNow(inst)) return false;
      const side = granterSide(s, u, inst); return !!side && side === u.side;
    };
    const isBurdened = (s, u, id) => {
      if (id === "contradiction") return false;
      const inst = u.states?.[id]; if (!inst) return false;
      if (flippedNow(inst)) return true;
      const side = granterSide(s, u, inst); return !!side && side !== u.side;
    };
    const paradoxBenefits = (s, u) => Object.keys(u.states || {}).filter((id) => isBenefited(s, u, id));
    const paradoxBurdens = (s, u) => Object.keys(u.states || {}).filter((id) => isBurdened(s, u, id));
    const newestBenefit = (s, u) => paradoxBenefits(s, u).sort((x, y) => (u.states[y].since ?? 0) - (u.states[x].since ?? 0))[0] || null;
    function paradoxPlant(s, u, n, by) {
      if (!live(u) || !(n > 0)) return 0;
      let inst = u.states?.contradiction;
      if (!inst) { inst = grant(s, u, "contradiction", { by }); if (!inst) return 0; inst.count = 0; }
      const room = Math.max(0, paradoxCap(s) - (inst.count ?? 0));
      const g = Math.min(room, n);
      if (g > 0) inst.count = (inst.count ?? 0) + g;
      else log(s, { kind: "state", actor: u.id, text: `${u.name}'s Contradiction is already at cap ${paradoxCap(s)}.` });
      return g;
    }
    // End of round: while Paradox is equipped by anyone in the battle, a unit holding both a benefited and a
    // burdened effect gains 1 (at most 1 a round this way). Two-Doors flips tick down on the holder's own turns.
    function paradoxAccrue(s) {
      if (!Object.values(s.actors || {}).some(paradoxEquipped)) return;
      for (const u of Object.values(s.actors || {})) {
        if (!live(u)) continue;
        if (paradoxBenefits(s, u).length && paradoxBurdens(s, u).length) paradoxPlant(s, u, 1, null);
      }
    }
    // End of the holder's own turn: for each stack the holder either loses 2 ΦF or ends one of their own
    // benefited effects (newest first). A stack they cannot pay for stays, up to the cap.
    function paradoxTurnEnd(s, a) {
      const inst = a?.states?.contradiction; if (!a || !live(a) || !inst) return;
      let n = inst.count ?? 0, paid = 0, ended = 0;
      while (n > 0) {
        if ((a.pf ?? 0) >= 2) { a.pf -= 2; n -= 1; paid += 1; }
        else { const b = newestBenefit(s, a); if (!b) break; remove(s, a, b, "a resolved Contradiction"); n -= 1; ended += 1; }
      }
      if (paid) log(s, { kind: "effect", actor: a.id, text: `${a.name} resolves ${paid} Contradiction for ${paid * 2} ΦF.` });
      if (ended) log(s, { kind: "effect", actor: a.id, text: `${a.name} ends ${ended} benefited effect${ended === 1 ? "" : "s"} to resolve Contradiction.` });
      if (n <= 0) remove(s, a, "contradiction", "resolved");
      else { inst.count = n; log(s, { kind: "effect", actor: a.id, text: `${a.name} cannot pay for ${n} Contradiction; ${n === 1 ? "it persists" : "they persist"}.` }); }
    }
    const paradoxBroke = (s, u) => (u.pf ?? 0) < 2 && !newestBenefit(s, u);   // cannot settle even one stack, so a planted one stands
    // What Barber's Blade does to one foe (presidency PR1, R-20261222-47), read by the cast, the AI's price and the AI's
    // offer alike. A stack is paid at 2 ΦF; each stack left unpaid takes rules.paradox.unpaidAp from the foe's next turn, unpaidApMax
    // at most a cast. Or the foe ends every benefited effect. They take the cheaper on the damage scale.
    function bladeOutcome(s, foe) {
      const R = PAR(s), n = foe.states?.contradiction?.count ?? 0, benefits = paradoxBenefits(s, foe);
      const pay = Math.min(2 * n, foe.pf ?? 0), unpaid = n - Math.floor(pay / 2), ap = Math.min(R.unpaidApMax ?? 30, unpaid * (R.unpaidAp ?? 10));
      const horn = pay * 0.3 + ap * (R.ai?.apWeight ?? 0.1), end = benefits.length * (R.ai?.endedBenefit ?? 1.5);
      return benefits.length && end < horn ? { n, pay: 0, unpaid: 0, ap: 0, ends: benefits } : { n, pay, unpaid, ap, ends: [] };
    }
    // Foes an area technique of Paradox reaches: at war with the caster, in radius, and on the same side of a sealed dream and of the astral plane.
    function paradoxAreaFoes(s, a, move, radius) {
      return Object.values(s.actors || {}).filter((u) => live(u) && !u.escaped && u.side !== a.side
        && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= radius && H.stanceFor(s, a, u) === "enemy"
        && H.dreamCanReach(s, a, move, u.x, u.y) && H.astralSameRegion(s, a.x, a.y, u.x, u.y));
    }
    const bladeFoes = (s, a, move) => paradoxAreaFoes(s, a, move, move?.area?.radius ?? 2).filter((u) => (u.states?.contradiction?.count ?? 0) > 0);
    // The AI is offered the Blade only when somebody in reach would pay, lose a benefit or lose AP.
    const paradoxOffer = (s, a, m) => m?.effect !== "paradoxBlade" || bladeFoes(s, a, m).some((u) => { const o = bladeOutcome(s, u); return o.pay || o.ap || o.ends.length; });
    // The cheaper horn, which everybody but the player takes (damage-scale: 1 ΦF = 0.3; ending one benefited effect = rules.paradox.ai.endedBenefit).
    function paradoxHorn(s, foe) {
      const R = PAR(s).ai || {};
      const ffV = Math.min(4, foe.pf ?? 0) * 0.3, bV = R.endedBenefit ?? 1.5;
      return ffV <= bV ? "ff" : "benefit";
    }
    // The name to print, or null while it is hidden from the caster's side (R-20261226-14, -15). The player's own sheet already shows their side's hidden
    // gear, so an enemy's cast on it says the name; a trait still asleep (latent) isn't on that sheet.
    function paradoxBenefitName(a, foe, id) {
      const def = defOf(id);
      return def && (!def.hidden || foe.states[id].revealed?.includes(a.side) || (foe.side === "player" && id !== "latent")) ? def.name : null;
    }
    // The two horns a fighter may choose between, each with its price; none when only one is open to them (FR3).
    function forkHorns(s, a, foe) {
      const b = newestBenefit(s, foe), pf = foe?.pf ?? 0; if (!b || pf <= 0 || !live(foe)) return [];
      const name = paradoxBenefitName(a, foe, b);
      return [{ kind: "payHorn", pf: Math.min(4, pf) }, { kind: "endHorn", name, text: name ? defOf(b).text || null : null }];
    }
    function paradoxForkFoe(s, a, foe, inst, H) {
      const b = newestBenefit(s, foe);
      if (!b && (foe.pf ?? 0) <= 0) {   // neither: +1 Contradiction (cap holds)
        paradoxPlant(s, foe, 1, a.id);
        log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${a.name}'s Morton's Fork finds ${foe.name} holding neither ΦF nor benefit: Contradiction.` });
        return;
      }
      if (forkHorns(s, a, foe).length && H?.openForkWindow?.(s, a, foe, inst)) return;   // the player picks their own horn (FR3, engine/window.js)
      paradoxPayHorn(s, a, foe, inst, null);
    }
    // `chosen` is what the player answered, payHorn or endHorn; anything else takes the cheaper horn. Read again here, so a horn that closed
    // while they were choosing is never charged.
    function paradoxPayHorn(s, a, foe, inst, chosen) {
      const b = newestBenefit(s, foe); if (!b && (foe.pf ?? 0) <= 0) return;
      const picked = !!forkHorns(s, a, foe).length && (chosen === "payHorn" || chosen === "endHorn"), says = picked ? "chooses their horn" : "pays the cheaper horn";
      let horn = "ff";
      if (!b) horn = "ff";                     // no benefit: must pay
      else if ((foe.pf ?? 0) <= 0) horn = "benefit";   // 0 ΦF: must end an effect
      else if (picked) horn = chosen === "payHorn" ? "ff" : "benefit";
      else horn = paradoxHorn(s, foe);         // both: the cheaper horn
      if (horn === "ff") {
        const pay = Math.min(4, foe.pf ?? 0); foe.pf -= pay;
        log(s, foe.side === "player"
          ? { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} ${says}: ${pay} ΦF.` }
          : { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} takes the ΦF horn: −${pay} ΦF.` });
      } else {
        const name = paradoxBenefitName(a, foe, b), what = name || "a benefit"; remove(s, foe, b, `${a.name}'s Morton's Fork`, !name);
        log(s, foe.side === "player"
          ? { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} ${says}: ending ${what}.` }
          : { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} takes the benefit horn: ends ${what}.` });
      }
    }
    function paradoxDoorsFoe(s, a, foe, inst) {
      const b = newestBenefit(s, foe);
      if (!b) {   // no benefited effect: plant 1 Contradiction instead
        paradoxPlant(s, foe, 1, a.id);
        log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${a.name}'s Two Doors finds ${foe.name} holding no benefit: Contradiction.` });
        return;
      }
      foe.states[b].paradoxFlipTurns = 1;
      const name = paradoxBenefitName(a, foe, b);
      const what = name ? `${foe.name}'s ${name}` : `a benefit on ${foe.name}`;
      log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${a.name}'s Two Doors flips ${what}: benefit becomes burden for a turn.` });
    }
    function paradoxBladeFoe(s, a, foe, inst) {
      const { n, pay, unpaid, ap, ends } = bladeOutcome(s, foe); if (!(n > 0)) return;
      if (ends.length) {
        for (const id of ends) remove(s, foe, id, `${a.name}'s Barber's Blade`, !paradoxBenefitName(a, foe, id));
        log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} ends ${ends.length} benefited effect${ends.length === 1 ? "" : "s"} for ${n} stacks.` });
      } else {
        foe.pf -= pay;
        if (ap) foe.nextActionCostAdd = (foe.nextActionCostAdd || 0) + ap;   // taken as their next turn starts (engine/turns.js)
        log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: !ap ? `${foe.name} pays ${pay} ΦF for ${n} Contradiction.`
          : `${foe.name} ${pay ? `pays ${pay} ΦF and ` : ""}cannot pay for ${unpaid} Contradiction: ${ap} AP comes off their next turn.` });
      }
      remove(s, foe, "contradiction", `${a.name}'s Barber's Blade`);
    }
    // R-20261226-06. Keep at most one resolved basic or refined move per user. A new unseen cast
    // replaces the previous sighting too. Strikes use the same sight test as the technique witness loop.
    const quineObserver = (u) => live(u) && (paradoxEquipped(u) || u.learned?.includes("quine"));
    function paradoxRecord(s, a, inst, strikePotency) {
      if (s.preview || inst.isEcho || inst.ability === "quine") return;
      const strike = strikePotency != null, tier = strike ? "basic" : inst.tier;
      if (tier !== "basic" && tier !== "refined") return;
      const witnesses = strike ? Object.values(s.actors).filter((u) => u.id !== a.id && quineObserver(u)
        && H.hasSight(s, u.x, u.y, a.x, a.y)).map((u) => u.id) : inst.quineWitnesses;
      if (!witnesses?.length) {
        if (s.lastTechByUnit) delete s.lastTechByUnit[a.id];
        return;
      }
      (s.lastTechByUnit ||= {})[a.id] = { round: s.round, ability: inst.ability, name: inst.name, tier, witnesses,
        potency: strikePotency ?? Math.round((inst.potency ?? 0) * (inst.mult ?? 1)), damageType: inst.damageType || "nigredo" };
    }
    function quineSource(s, a, foe) {
      const last = s.lastTechByUnit?.[foe.id];
      return last?.round === s.round && last.witnesses?.includes(a.id) ? last : null;
    }
    const quinePotency = (last) => Math.min(8, Math.floor((last?.potency || 0) * 0.5));
    function paradoxQuineFoe(s, a, foe, inst, H) {
      const last = quineSource(s, a, foe);
      if (!last) {
        log(s, { kind: "miss", actor: a.id, target: foe.id, ability: inst.ability, text: `${a.name} cannot echo ${foe.name}’s last move. Quine needs a basic or refined technique seen this round.` });
        return;
      }
      const echoPot = quinePotency(last);
      const dmgType = last.damageType || "nigredo";
      log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${a.name} echoes ${foe.name}'s ${last.name} (${echoPot} ${dmgType}).` });
      if (echoPot > 0 && H?.hit) {
        H.hit(s, a, foe, { name: inst.name, ability: inst.ability, concept: "paradox", delivery: "line", isEcho: true, echoGuardBypass: 4, damageType: dmgType }, echoPot, [`Quine echoes ${last.name} at ×0.5 (cap 8).`], { label: inst.name, damageType: dmgType });
      }
    }
    // The largest benefit is the one a flip turns around the most: its strongest damage modifier's departure from 1. A state with no modifier has
    // nothing to invert, so its count (often only the turns it has left) decides no more than a tie; after that, the newest.
    function largestBenefit(s, foe) {
      const magnitude = (id) => Math.max(0, ...(defOf(id)?.mods || []).map((m) => Math.abs((m.mult ?? 1) - 1)));
      return paradoxBenefits(s, foe).sort((x, y) =>
        magnitude(y) - magnitude(x) || (foe.states[y].count ?? 0) - (foe.states[x].count ?? 0) || (foe.states[y].since ?? 0) - (foe.states[x].since ?? 0))[0];
    }
    const statementFoes = (s, a, move) => paradoxAreaFoes(s, a, move, move.area?.radius ?? 3);
    function paradoxLiar(s, a, inst) {
      const foes = statementFoes(s, a, inst);
      if (!foes.length) { log(s, { kind: "miss", actor: a.id, ability: inst.ability, text: `${inst.name} finds no foe in range.` }); return; }
      for (const foe of foes) {
        // R-20261226-04: resolving before impact prevents the flip and the lock, even after the new stacks arrive.
        const pile = foe.states?.contradiction, stacked = (pile?.count ?? 0) > 0;
        paradoxPlant(s, foe, 2, a.id);
        if (!stacked) continue;
        const b = largestBenefit(s, foe);
        if (b) {
          foe.states[b].paradoxFlipTurns = 1;
          const name = paradoxBenefitName(a, foe, b);
          const what = name ? `${foe.name}'s ${name}` : `A benefit on ${foe.name}`;
          log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${what} flips for a turn.` });
        }
        // Each caster keeps their own deadline. Clearing the pile discards all locks, even on a same-turn replant.
        (pile.benefitLocks ||= {})[a.id] = { holder: foe.id, untilOwnerTurn: (a.ownerTurns || 0) + 1 };
        log(s, { kind: "effect", actor: a.id, target: foe.id, ability: inst.ability, text: `${foe.name} cannot gain or refresh friendly states until Contradiction clears or ${a.name}'s next turn starts.` });
      }
    }
    function benefitsLocked(s, unit) {
      const pile = unit.states?.contradiction;
      if (!(pile?.count > 0) || !pile.benefitLocks) return false;
      return Object.entries(pile.benefitLocks).some(([by, lock]) => {
        const caster = s.actors?.[by];
        return unit.id === lock.holder && live(caster) && (caster.ownerTurns || 0) < lock.untilOwnerTurn;
      });
    }
    // Technique entry for the FR1a/FR1b Paradox techniques (resolve.js dispatches inst.effect here).
    function paradoxResolve(s, a, inst, H) {
      if (inst.effect === "paradoxFork" || inst.effect === "paradoxDoors" || inst.effect === "paradoxQuine") {
        const foe = s.actors[inst.targets?.[0]];
        if (!foe || foe.defeated) { log(s, { kind: "miss", actor: a.id, ability: inst.ability, text: `${inst.name} has no living target.` }); return; }
        if (inst.effect === "paradoxFork") paradoxForkFoe(s, a, foe, inst, H);
        else if (inst.effect === "paradoxDoors") paradoxDoorsFoe(s, a, foe, inst);
        else paradoxQuineFoe(s, a, foe, inst, H);
        return;
      }
      if (inst.effect === "paradoxLiar") { paradoxLiar(s, a, inst); return; }
      if (inst.effect === "paradoxBlade") {
        const foes = bladeFoes(s, a, inst);
        if (!foes.length) { log(s, { kind: "miss", actor: a.id, ability: inst.ability, text: `${inst.name} finds no stacked foe in range; the stacks stand.` }); return; }
        for (const foe of foes) paradoxBladeFoe(s, a, foe, inst);
        return;
      }
    }
    // AI: the expected damage-scale swing of the three dilemmas, minus the caster's ΦF at 0.3, plus a premium for
    // forcing the dilemma (tuning, not spec behavior).
    function paradoxAi(s, a, cand) {
      const d = abOf(cand?.ability);
      if (!d || (d.effect !== "paradoxFork" && d.effect !== "paradoxDoors" && d.effect !== "paradoxBlade" && d.effect !== "paradoxLiar")) return null;
      const R = PAR(s).ai || {}, endedBenefit = R.endedBenefit ?? 1.5, premium = R.dilemmaPremium ?? 0.5;
      const cast = (d.cost ?? 0) * 0.3;
      // R-20261226-10. Price only new stacks and one visible benefit the announcement could invert now.
      // A future attempt to add a benefit during the lock is not guaranteed.
      if (d.effect === "paradoxLiar") {
        let swing = 0;
        for (const u of statementFoes(s, a, d)) {
          if (H.Stealth?.concealed(u) || H.Instinct?.hidden(a, u) || !H.hasSight(s, a.x, a.y, u.x, u.y)) continue;
          const n = u.states?.contradiction?.count ?? 0;
          swing += Math.max(0, Math.min(2, paradoxCap(s) - n)) * (R.plantedStack ?? 0.75);
          if (n > 0 && visibleTo(s, u, a.side).some(st => isBenefited(s, u, st.id))) swing += endedBenefit;
        }
        return swing - cast;
      }
      const foeAt = Array.isArray(cand.target) ? cand.target : null;
      const foe = typeof cand.target === "string" ? s.actors[cand.target]
        : foeAt ? Object.values(s.actors).find((u) => live(u) && u.side !== a.side && u.x === foeAt[0] && u.y === foeAt[1]) : null;
      if (foe && d.effect !== "paradoxBlade" && paradoxBroke(s, foe) && (d.effect === "paradoxDoors" || !(foe.pf > 0)) && (foe.states?.contradiction?.count ?? 0) >= paradoxCap(s)) return -cast;   // the plant would do nothing at the cap
      if (d.effect === "paradoxFork") {
        if (!foe) return 0;
        const b = newestBenefit(s, foe);
        const swing = !b ? ((foe.pf ?? 0) > 0 ? Math.min(4, foe.pf) * 0.3 : 0.6) : Math.min(Math.min(4, foe.pf ?? 0) * 0.3, endedBenefit);
        return swing - cast + premium;
      }
      if (d.effect === "paradoxDoors") {
        if (!foe) return 0;
        return (newestBenefit(s, foe) ? endedBenefit * 0.5 : 0.6) + (paradoxBroke(s, foe) ? R.plantedStack ?? 0.75 : 0) - cast + premium;
      }
      const foes = bladeFoes(s, a, d);
      // Clearing a foe's pile is worth at least one ended benefit. AP lost is priced as everywhere in ai.js: that fighter's best damage per point.
      const swing = foes.reduce((t, u) => { const o = bladeOutcome(s, u); return t + Math.max(endedBenefit, o.pay * 0.3 + o.ends.length * endedBenefit + (o.ap ? o.ap * Math.max(R.apWeight ?? 0.1, H.apWorth?.(s, u) ?? 0) : 0)); }, 0);
      return swing - cast + (foes.length ? premium : 0);
    }

    function grant(s, unit, id, opt = {}) {
      const def = defOf(id); if (!def || !live(unit)) return null;
      if (id !== "contradiction" && benefitsLocked(s, unit) && granterSide(s, unit, opt) === unit.side) {
        const label = def.hidden ? "a friendly state" : def.name;
        log(s, { kind: "state", actor: unit.id, text: `This Statement Is False prevents ${unit.name} from gaining ${label}.` });
        return null;
      }
      for (const oid of Object.keys(unit.states || {})) {   // a held state may refuse a grant (refusesGrant: ids): incapacitated cannot be extended, and steadied refuses it for a turn
        const od = defOf(oid);
        if (od?.refusesGrant?.includes(id)) { if (!quiet(od, unit.states[oid])) log(s, { kind: "state", actor: unit.id, text: `${unit.name} is ${od.name} and shrugs off ${def.name}.` }); return null; }
      }
      if (unit.states?.[id]) revertBody(unit, unit.states[id]);   // a re-grant refreshes: the old body comes off before the new one goes on
      if (def.group) for (const oid of Object.keys(unit.states || {})) if (oid !== id && defOf(oid)?.group === def.group) remove(s, unit, oid, `${def.name} takes its place`);
      const states = (unit.states ||= {});   // after the group sweep: removing the last state drops unit.states
      // clock.max caps a technique's own turn count (an incapacitating technique asking for 5 turns gets the row's 2)
      const inst = { id, by: opt.by || null, link: opt.link || null, since: unit.ownerTurns || 0, at: [unit.x, unit.y],
        count: def.clock ? Math.min(opt.count ?? def.clock.n, def.clock.max ?? Infinity) : null, hurt: 0, fires: {}, revealed: [], cue: opt.cue || null };
      states[id] = inst;
      applyBody(unit, def, inst);
      say(s, unit, def, inst, `${unit.name} is ${def.name}.`, opt.by);
      if (def.offers) syncOffers(s);
      return inst;
    }
    function remove(s, unit, id, why = "", unnamed = false) {
      const inst = unit?.states?.[id], def = defOf(id); if (!inst) return false;
      const hush = unnamed || (def ? quiet(def, inst) : true);
      revertBody(unit, inst);
      delete unit.states[id]; if (!Object.keys(unit.states).length) delete unit.states;
      if (def && !hush) log(s, { kind: "state", actor: unit.id, text: `${unit.name} is no longer ${def.name}${why ? `: ${why}` : ""}.`, why: def.why ? [def.why] : [] });
      if (def?.offers) syncOffers(s);
      return true;
    }
    // A breaker that fires ends the state, then runs its own effects (a cutscene, a line).
    function breakWith(s, holder, inst, def, b, why, ctx = {}) {
      remove(s, holder, def.id, why);
      if (b.do) run(s, holder, inst, def, b.do, ctx);
    }
    // Offered abilities: each unit's stateOffers lists what its allies' states let it use (engine abilitiesOf reads it).
    function syncOffers(s) {
      const units = Object.values(s.actors || {});
      for (const u of units) {
        const ids = [];
        for (const h of units) {
          if (h.side !== u.side || !live(h) || !h.states) continue;
          each(h, (st, def) => { if (def.offers?.ability && (def.id !== "latent" || st.revealed.includes(u.side)) && !ids.includes(def.offers.ability) && (def.offers.to || "allies") === (h.id === u.id ? "self" : "allies")) ids.push(def.offers.ability); });
        }
        if (ids.length) u.stateOffers = ids; else delete u.stateOffers;
      }
    }
    // The end of a state with a clock: its closing effects run (a wake-up, a fall), then it is gone.
    function finish(s, holder, inst, def) {
      const then = def.clock?.then; remove(s, holder, def.id, "it has run its course");
      if (then) run(s, holder, inst, def, then, {});
    }
    // Ajin R1: the holder's anchor — a visibly marked trap entry (kind "anchor") that never springs. Planted with
    // the mark, it waits for the relocation and the return; nothing else reads it.
    const anchorOf = (s, holder) => (s.traps || []).find((t) => t.kind === "anchor" && t.owner === holder.id && !t.spent) || null;
    // A traversable path of at most 2 tiles from the holder to the tile: open ground only (the relicReach rule).
    function anchorPath(s, holder, tx, ty) {
      const ak = (x, y) => `${x},${y}`, prev = new Map([[ak(holder.x, holder.y), null]]); let edge = [[holder.x, holder.y]];
      const open = (x, y, fx, fy) => { if (!H.inside(s, x, y) || (H.dreamSame && !H.dreamSame(s, fx, fy, x, y)) || H.tileAt(s, x, y).blocksMove || H.actorAt(s, x, y) || H.unitAt?.(s, x, y)) return false;
        const b = H.barrierAt(s, x, y); return !(b && !b.passable) && H.heightAt(s, fx, fy) - H.heightAt(s, x, y) < 2; };
      for (let n = 0; n < 2 && edge.length; n++) { const next = [];
        for (const [x, y] of edge) for (const [dx, dy] of H.DIRS) { const nx = x + dx, ny = y + dy; if (prev.has(ak(nx, ny)) || !open(nx, ny, x, y)) continue; prev.set(ak(nx, ny), [x, y]); next.push([nx, ny]); }
        edge = next; }
      if (!prev.has(ak(tx, ty))) return null;
      const out = []; for (let cur = [tx, ty]; cur && !(cur[0] === holder.x && cur[1] === holder.y); cur = prev.get(ak(cur[0], cur[1]))) out.unshift(cur);
      return out;
    }
    function run(s, holder, inst, def, effects, ctx) {
      for (const e of effects || []) {
        if (e.healLF != null && live(holder) && holder.lf > 0) {
          const want = typeof e.healLF === "number" ? e.healLF : Math.round(holder.maxLF * (e.healLF.frac || 0));
          const got = Math.max(0, Math.min(want, holder.maxLF - holder.lf));
          if (got > 0) { holder.lf += got; if (!quiet(def, inst)) log(s, { kind: "heal", actor: holder.id, text: `${holder.name} recovers ${got} LF (${def.name}).`, why: def.why ? [def.why] : [] }); healed(s, holder, got); }
        } else if (e.grant) {
          const to = e.to === "source" ? ctx.src : holder;
          const origin = e.byOrigin ? (inst.by || holder.id) : holder.id;   // Cure (S1): an order carries the installer through a cue; a plain trigger grant names the holder
          if (to && to.id !== undefined) grant(s, to, e.thematic?.[to.character] || e.grant, { by: origin, link: origin, count: e.turns });   // rule 6: a stronger state for the story partner
        } else if (e.remove) {
          const from = e.from === "source" ? ctx.src : holder;
          if (from) remove(s, from, e.remove, def.name);
        } else if (e.count != null) {
          if (inst.count != null) { inst.count += e.count; if (inst.count <= 0 && holder.states?.[def.id] === inst) finish(s, holder, inst, def); }
        } else if (e.step) {   // Cure: one safe tile away from whoever set it; a gone caster cancels it and the state ends
          const from = s.actors[inst.by];
          if (!from || !live(from)) { remove(s, holder, def.id, "the one who spoke is gone"); continue; }
          const to = safeStep(s, holder, from);
          if (to) { holder.x = to[0]; holder.y = to[1]; H.breakHoldsApart?.(s, holder); log(s, { kind: "state", actor: holder.id, tiles: [to], text: `${holder.name} steps back, as told.` }); }
          else log(s, { kind: "state", actor: holder.id, text: `${holder.name} has nowhere safe to step.` });
        } else if (e.rally) {   // Cure: a unit that fled the fear check and is still on the map stands again
          if (holder.routed && live(holder)) { delete holder.routed; log(s, { kind: "state", actor: holder.id, text: `${holder.name} breathes, and the fear lets go.` }); }
        } else if (e.leave) {   // Cure: the holder leaves the battle (the same fields as the leaveBattle effect, actions.js)
          if (live(holder)) { holder.defeated = true; holder.escaped = !e.noXp; holder.noXp = !!e.noXp; holder.leaveReason = e.reason; Spirit()?.onExit?.(s, holder, H); log(s, { kind: "state", actor: holder.id, text: e.reason || `${holder.name} leaves.` }); }
        } else if (e.offBoard) {   // Ajin R1 (Continuity Break): the holder leaves the map but is not defeated — pending, still counts while held
          if (live(holder) && !holder.defeated) { holder.notArrived = true; log(s, { kind: "state", actor: holder.id, text: `${holder.name} steps out of the world, held elsewhere.` }); }
        } else if (e.moveToAnchor) {   // Ajin R1 (Reserve Pattern): relocate to the holder's anchor when a traversable path of at most 2 tiles remains
          const anchor = anchorOf(s, holder), path = anchor && anchorPath(s, holder, anchor.x, anchor.y);
          if (anchor && path) {
            const from = [holder.x, holder.y];
            holder.x = anchor.x; holder.y = anchor.y; H.breakHoldsApart?.(s, holder);
            log(s, { kind: "state", actor: holder.id, tiles: [[anchor.x, anchor.y]], text: `${holder.name} falls back to the anchor.` });
            if (s.terrainEffects?.length) H.KaijuMoves?.crawl(s, holder, "falls back onto", from);
          }
          else log(s, { kind: "state", actor: holder.id, text: `${holder.name} reaches for the anchor, and it is out of reach.` });
        } else if (e.returnToAnchor) {   // Ajin R1 (Continuity Break): come back at the anchor, or stay defeated when it is blocked
          const anchor = anchorOf(s, holder);
          if (!anchor || H.actorAt(s, anchor.x, anchor.y) || H.unitAt?.(s, anchor.x, anchor.y)) {
            holder.defeated = true; H.pactLeave?.(s, holder); Spirit()?.onDeath?.(s, holder, null, H);
            log(s, { kind: "defeat", target: holder.id, text: `${holder.name} cannot find the anchor, and stays defeated.` });
          } else {
            for (const id of Object.keys(holder.states || {})) if (defOf(id)?.clock) remove(s, holder, id, "the return leaves it behind");   // temporary buffs end; clockless vows stay
            holder.x = anchor.x; holder.y = anchor.y; holder.notArrived = false;
            holder.lf = Math.min(26, holder.maxLF); holder.returnAp = 50;
            log(s, { kind: "state", actor: holder.id, tiles: [[anchor.x, anchor.y]], text: `${holder.name} reconstitutes at the anchor: 26 LF, 50 AP.` });
          }
        } else if (e.dropTreasure) {   // Treasure Hunter (TH1): the carried treasure falls as a pickup beside the holder (either side may take it)
          dropTreasure(s, holder, inst);
        } else if (e.log) say(s, holder, def, inst, e.log);
        else if (e.scene && !quiet(def, inst)) log(s, { kind: "stateScene", actor: holder.id, state: def.id, title: e.scene.title, line: e.scene.line, ...(e.scene.said ? { said: e.scene.said === "source" ? ctx.src?.name : e.scene.said } : {}), text: e.scene.line });
      }
    }
    function fire(s, holder, inst, def, on, ctx) {
      (def.triggers || []).forEach((t, i) => {
        if (t.on !== on || holder.states?.[def.id] !== inst) return;
        if (t.if?.family && ![].concat(t.if.family).includes(ctx.family)) return;
        if (t.if?.minDamage && !(ctx.dealt >= t.if.minDamage)) return;
        if (t.if?.cue && !cueMet(s, holder, inst.cue)) return;   // Cure: the stored cue must be met at the holder
        if (t.limit != null && (inst.fires[i] || 0) >= t.limit) return;
        inst.fires[i] = (inst.fires[i] || 0) + 1;
        run(s, holder, inst, def, t.do, ctx);
      });
    }

    // ── Gate. apply() asks once for every action; the AI and the move lists ask the same question so a refused act is never chosen.
    function gateHit(g, action, adef) {
      const kind = KIND[action.type], blocks = g.blocks || [];
      if (action.type === "end") return false;
      if (kind === "ability" && (g.except || []).includes(action.ability)) return false;
      if (blocks.includes("all")) return true;
      if (kind && blocks.includes(kind)) return true;
      if (kind === "ability") {
        if (blocks.includes(`ability:${action.ability}`)) return true;
        if (adef?.tier === "ultimate" && blocks.includes("ultimate")) return true;
        if (adef?.damageType && blocks.includes(`channel:${adef.damageType}`)) return true;
      }
      return false;
    }
    function refuses(s, a, action) {
      if (!a || !action) return null;
      const adef = action.type === "ability" ? abOf(action.ability) : null;
      { const aimNo = H.RivalAims?.refuses?.(s, a, action, typeof action.ability === "string" ? abOf(action.ability) : null); if (aimNo) return aimNo; }   // Rival Aims RA2: a fired forbid closes rites, summons or ultimates to the opposing side (modes/rival-aims.js)
      const S = adef?.states;   // the ability's own rules: one use a turn per key, and no switching to what you already are
      if (S?.once && a.stateOnce?.[S.once] === a.ownerTurns) return `${a.name} can only do that once a turn.`;
      if (S?.unlessHeld) for (const g of S.grant || []) if (g.to === "self" && a.states?.[g.id]) return `${a.name} is already ${defOf(g.id)?.name || g.id}.`;
      if (!a.states) return null;
      let why = null;
      each(a, (inst, def) => { if (!why && def.gate && gateHit(def.gate, action, adef)) why = `${a.name} is ${def.name}: ${def.gate.reason || def.text || "that is not possible now"}`; });
      return why;
    }
    const refusesAbility = (s, a, id) => refuses(s, a, { type: "ability", ability: id });
    const refusesKind = (s, a, kind) => refuses(s, a, { type: kind });
    // A unit shut out of everything but ending its turn has nothing for the AI to consider.
    function blocksAll(s, a) {
      let all = false;
      each(a, (inst, def) => { if (def.gate?.blocks?.includes("all") && !(def.gate.except || []).length) all = true; });
      return all;
    }

    // ── Modifier.
    function damageMods(s, src, tgt, inst, damageType) {
      if (!src?.states && !tgt?.states) return null;
      let mult = 1; const notes = [];
      // Card-sourced rows (a def tagged cardMod, CARDS.md section 17) never multiply each other: per unit per direction only the
      // strongest applies (the mult farthest from 1; ties keep the row already held), and it multiplies with non-card rows as usual.
      const read = (u, on) => {
        let best = null;
        each(u, (st, def) => {
          for (const m of def.mods || []) {
            if (m.on !== on || (m.family && ![].concat(m.family).includes(damageType))) continue;
            if (def.cardMod === on || def.cardMod === "both") { if (!best || Math.abs(m.mult - 1) > Math.abs(best.mult - 1)) best = { mult: m.mult, def, st }; continue; }
            const eff = flipMult(st, m.mult); mult *= eff;
            if (!quiet(def, st)) notes.push(flippedNow(st) ? `${def.name} ×${eff} (flipped).` : `${def.name} ×${m.mult}.`);
          }
        });
        if (best) { const eff = flipMult(best.st, best.mult); mult *= eff; if (!quiet(best.def, best.st)) notes.push(flippedNow(best.st) ? `${best.def.name} ×${eff} (flipped).` : `${best.def.name} ×${best.mult}.`); }
      };
      read(tgt, "taken"); if (src && src !== tgt) read(src, "dealt");
      return mult === 1 && !notes.length ? null : { mult, notes };
    }

    // ── Trigger, hurt breaker, hit clock.
    function afterHit(s, src, tgt, inst, dealt, damageType) {
      if (!(dealt > 0)) return;
      H.Cards?.lavaDamaged?.(s, tgt, dealt);   // Fire Dance D0: damage to the centre breaks the prototype Lava ring at once
      const ctx = { src, dealt, family: damageType || inst?.damageType };
      cutKeepsake(s, src, tgt, inst);   // Treasure Hunter (TD1)
      if (tgt?.states) {
        each(tgt, (st, def) => {
          fire(s, tgt, st, def, "hit", ctx);
          if (tgt.states?.[def.id] !== st) return;
          st.hurt += dealt;
          const hurt = (def.breakers || []).find((b) => b.hurt != null && st.hurt >= b.hurt);
          if (hurt) { breakWith(s, tgt, st, def, hurt, src ? `${src.name}'s blow` : "the blow", ctx); return; }
          if (def.clock?.counts === "hits") { st.count -= 1; if (st.count <= 0) finish(s, tgt, st, def); }
        });
        if (tgt.lf <= 0) each(tgt, (st, def) => fire(s, tgt, st, def, "defeat", ctx));
      }
      if (src?.states && src !== tgt) {
        each(src, (st, def) => { fire(s, src, st, def, "dealt", ctx); if (tgt && tgt.lf <= 0) fire(s, src, st, def, "kill", { ...ctx, src: tgt }); });
      }
    }

    // ── Breakers that look at the board, and clocks that count turns and rounds.
    function adjacentBreak(s, holder, st, def) {
      for (const b of def.breakers || []) {
        if (!b.adjacentTrait) continue;
        const near = Object.values(s.actors).some((u) => u.id !== holder.id && live(u) && beside(u, holder) && H.hasTrait(u, b.adjacentTrait)
          && (!b.side || (b.side === "ally") === (u.side === holder.side)));
        if (near) { breakWith(s, holder, st, def, b, `a ${b.adjacentTrait} unit stands beside them`); return true; }
      }
      return false;
    }
    // { present: characterId }: the state ends the moment that character stands on the field (Jambavan beside Hanuman's side).
    function presenceBreak(s, holder, st, def) {
      for (const b of def.breakers || []) {
        if (!b.present) continue;
        const who = Object.values(s.actors).find((u) => u.id !== holder.id && live(u) && u.character === b.present
          && (b.side === "foe" ? u.side !== holder.side : u.side === holder.side));
        if (who) { breakWith(s, holder, st, def, b, `${who.name} is here`, { src: who }); return true; }
      }
      return false;
    }
    function presenceSweep(s) {
      for (const u of Object.values(s.actors)) if (u.states && live(u)) each(u, (st, def) => presenceBreak(s, u, st, def));
    }
    function battleStart(s) {
      for (const u of Object.values(s.actors)) for (const id of H.C.characters?.[u.character]?.startStates || []) if (!u.states?.[id]) grant(s, u, id);
      presenceSweep(s);
      syncOffers(s);
      H.Factions?.rivalsMeet?.(s);   // rivals on the field: one log line each (factions.js)
    }
    function turnStart(s, a) {
      for (const st of Object.values(a?.states || {})) if (st?.paradoxFlipTurns != null) { if (st.paradoxFlipTurns > 0) st.paradoxFlipTurns -= 1; else delete st.paradoxFlipTurns; }   // FR1a rework: a Two-Doors flip covers the holder's next full turn, then clears
      H.Cards?.sweep(s);   // Battle Cards C4: a zone grants and takes back its hidden rows at every unit's turn start
      H.Cards?.lavaTurnStart?.(s, a);   // Fire Dance D0: prototype Lava ring scorches foes adjacent to the centre or its allied links
      H.Factions?.rivalsMeet?.(s);   // a rival who arrived since
      presenceSweep(s);   // someone who arrived since (a late ally) counts from the next turn's start
      placeSweep(s);      // a holder pushed out, or a granter gone, during someone else's turn
      syncOffers(s);      // a defeated holder's offer goes with it
      compassSweep(s);    // Treasure Hunter (TH1b): a pickup that left the field between actions takes its mark's discount with it
      each(a, (st, def) => {
        if (def.clock?.counts === "ownerTurns") { if (st.count <= 0) { finish(s, a, st, def); return; } st.count -= 1; }   // n covers n of the holder's turns
        if (adjacentBreak(s, a, st, def)) return;
        fire(s, a, st, def, "turnStart", {});
      });
    }
    function roundEnd(s) {
      paradoxAccrue(s);   // Paradox FR1a: scoped accrual before the clocks tick
      for (const u of Object.values(s.actors)) if (u.curePeelUntil && !unmasks(u))
        for (const [id, until] of Object.entries(u.curePeelUntil)) if (until <= s.round) restoreLayer(s, u, id);
      H.Cards?.zoneTick(s);   // Battle Cards C4: a zone's rounds tick down before the rows' own clocks
      for (const a of Object.values(s.actors)) if (a.states) each(a, (st, def) => {
        if (def.clock?.counts === "rounds") { st.count -= 1; if (st.count <= 0) { finish(s, a, st, def); return; } }
        adjacentBreak(s, a, st, def);
      });
    }

    // ── Ability data: def.states.grant = [{ id, to: "self" | "target", turns? }]; a state's { ability } breakers.
    function afterAction(s, a, action) {
      placeSweep(s, a?.id);   // any action can move a holder (a step, a shove, a pull): moved and apart breakers look after every one
      H.Cards?.sweep(s);   // Battle Cards C4: so does a zone: a unit that stepped or was pushed out loses its row, one that stepped in gains it
      relicSweep(s);     // Treasure Hunter (TD1): a seized relic goes when its status would have (a turn's end is an action, so the next turn starts without it)
      compassSweep(s);   // Treasure Hunter (TH1b): a compass mark goes when its pickup does
      if (action?.type === "move" && s.terrainEffects?.length && relicPathOf(s, a)) s.terrainEffects = s.terrainEffects.filter((e) => !(e.kind === "relicPath" && e.owner === a.id));   // Relic Path: his next move spends it, walked or not
      if (action?.type !== "ability" || !action.ability) return;
      const def = abOf(action.ability);
      const at = typeof action.target === "string" ? s.actors[action.target]
        : Array.isArray(action.target) ? Object.values(s.actors).find((u) => !u.defeated && u.x === action.target[0] && u.y === action.target[1]) : null;
      for (const g of def?.states?.grant || []) {
        const R = def.area?.radius ?? 2;
        const to = g.to === "self" ? [a] : g.to === "allies" ? Object.values(s.actors).filter((u) => u.id !== a.id && live(u) && u.side === a.side && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= R) : at ? [at] : [];
        for (const u of to) grant(s, u, g.thematic?.[u.character] || g.id, { by: a.id, count: g.turns, cue: g.cue });   // cue: Cure (S1), the order's stored cue (flame, water or question)   // thematic: the story partner gets the stronger state
      }
      if (def?.states?.once) (a.stateOnce ||= {})[def.states.once] = a.ownerTurns;
      placeSweep(s, a?.id);   // and again after the ability's own grants and moves
      if (action.ability === "remind" && live(at) && at.side === a.side && !unmasks(at)) restoreLayer(s, at);
      breakFor(s, at || a, action.ability, a);
    }
    // The holder's { ability } breakers for this ability fire now. afterAction calls it; an ability whose breaker must fire
    // before its own blow lands (the Brahmastra on Ravana's heads) calls it first from its resolve.
    function breakFor(s, on, abilityId, a) {
      if (!on?.states) return;
      const def = abOf(abilityId);
      each(on, (st, d) => {
        for (const b of d.breakers || []) {
          if (b.ability !== abilityId) continue;
          if (b.from && (b.from === "ally") !== (a.side === on.side)) continue;
          breakWith(s, on, st, d, b, `${a.name}'s ${def?.name || abilityId}`, { src: a }); break;
        }
      });
    }

    // ── Breakers that watch positions (moved, apart), swept after every action and at each turn start.
    function placeSweep(s, mover = null) {
      H.reconcileFields?.(s, null, mover);   // living tiles L3: first settle who stands on their side's moss, so a push along the mat is not a loss
      for (const u of Object.values(s.actors)) if (u.states && live(u)) each(u, (st, def) => {
        for (const b of def.breakers || []) {
          if (b.moved && st.at && (u.x !== st.at[0] || u.y !== st.at[1])) { breakWith(s, u, st, def, b, `${u.name} stepped out`); return; }
          if (b.apart != null && st.by) { const g = s.actors[st.by];
            if (!g || !live(g) || Math.max(Math.abs(g.x - u.x), Math.abs(g.y - u.y)) > b.apart) { breakWith(s, u, st, def, b, g && live(g) ? `${g.name} is too far away` : "the one who drew it is down"); return; } }
        }
      });
    }
    // Survive the killing blow (survive.js, one base rule): damage.js asks here once. The registered rules (the Mummy's Retinue
    // Rises, the Martial Artist's Zenkai) go first, then any held state's lethal trigger (Lakshmana). Each is once a battle.
    const Spirit = () => (typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit) || null;
    const Survive = () => (typeof module === "object" && module.exports ? require("../survive.js") : self.ConceptCombatSurvive);
    // Still Standing (Cactus War, SA4c4): the first fall below 1 LF each battle leaves it at 1 (one base rule, once a battle).
    const stillStanding = { id: "still_standing", holds: (s, u) => H.hasTrait(u, "still_standing"),
      then: (s, u) => log(s, { kind: "effect", actor: u.id, tiles: [[u.x, u.y]], text: `${u.name} is Still Standing: it stays at 1 LF.` }) };
    // Battle Scars (Cactus War, SA4c4): a condition is a held, shown state of the State Kit's table (hidden bookkeeping states do not count).
    const conditionCount = (u) => Object.keys(u?.states || {}).filter((id) => { const d = defOf(id); return d && !d.hidden; }).length;
    function beforeDefeat(s, u, CH) {
      if (H.Pip?.is(u) && (u.lf || 0) <= 0 && !u.defeated && !u.pip?.carriedHome) { H.Pip.carryHome(s, u, H.pipH(), null); return true; }   // CC1: a bled-out ward is carried home like a struck-down one, through the same survival funnel as the hit gate
      if (H.TitanSlayer?.falling(u)) return true;   // already coming apart: the rest of this blow finds nobody else to fell
      let saved = Survive().first(s, u, [H.TitanSlayer?.survivor, H.Bonds?.survivor, H.ClassRuntime?.Martial?.survivor, stillStanding], CH);
      if (!saved) each(u, (st, def) => { if (saved) return;
        (def.triggers || []).forEach((t, i) => { if (saved || t.on !== "lethal") return;
          saved = Survive().survive(s, u, { id: `state:${def.id}:${i}`, holds: () => u.states?.[def.id] === st, then: () => fire(s, u, st, def, "lethal", {}) }, CH); }); });
      // RT4: this is also where a trap or bleeding can leave its victim alive at 1 LF.
      if (saved && s.tandemSigils) H.summonRules.Trial.afterHarm(s, u, log);
      return saved || !!H.Dispatch?.holdForCourt(s, H, u);   // the police pursuit (PP4), after anything of their own that keeps them up
    }
    // Healing of n or more at once ends a state with { healed: n } (Sanjeevani raising a felled Lakshmana).
    function healed(s, u, n) {
      if (!(n > 0) || !u?.states) return;
      each(u, (st, def) => { const b = (def.breakers || []).find((x) => x.healed != null && n >= x.healed); if (b) breakWith(s, u, st, def, b, "healed"); });
    }

    // ── AI: an ability's def.states.ai, paid only when it would change something.
    // Advice (Mala, 2026-10-24): a unit holding an advice state "considers" holding back. Damaging candidates cost
    // rules.advice.weight per valence point at or above the threshold toward whoever gave it, up to max. Stubborn units and
    // advice marked heed: false are never moved. Returns the cost (damage scale), 0 when nothing applies.
    function holdBack(s, a) {
      const R = s.rules.advice; if (!R || !a?.states || H.hasTrait(a, "stubborn")) return 0;
      let cost = 0;
      for (const inst of Object.values(a.states)) {
        const d = defOf(inst.id); if (!d?.advice || d.advice.heed === false) continue;
        const v = H.Factions?.valence(s, a, s.actors[inst.by]) ?? 0;
        if (v >= R.threshold) cost = Math.max(cost, Math.min(R.max, R.weight * (v - R.threshold + 1)));
      }
      return cost;
    }
    function aiValue(s, a, cand) {
      if (cand?.type !== "ability") return null;
      { const pv = paradoxAi(s, a, cand); if (pv != null) return pv; }   // Paradox FR1a: the three dilemmas price their foe's cheaper horn
      { const hv = huntAi(s, a, cand); if (hv != null) return hv; }   // Treasure Hunter (TH1b): his Survey on loot and his three techniques
      const d = abOf(cand.ability);
      if (d?.effect === "cure") return cureAi(s, a, cand);
      const w0 = d?.states?.ai; if (w0 == null) return null;
      const near = (n) => Object.values(s.actors).some((u) => live(u) && u.side !== a.side && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= n);
      const w = typeof w0 === "number" ? w0 : (w0.clear != null && near(w0.clear)) || (w0.below != null && a.lf > a.maxLF * w0.below) ? 0 : w0.value;
      const t = typeof cand.target === "string" ? s.actors[cand.target]
        : Array.isArray(cand.target) ? Object.values(s.actors).find((u) => !u.defeated && u.x === cand.target[0] && u.y === cand.target[1]) : null;
      const breaks = !!t && Object.keys(t.states || {}).some((id) => (defOf(id)?.breakers || []).some((b) => b.ability === cand.ability && (!b.from || (b.from === "ally") === (a.side === t.side))));
      const grants = (d.states.grant || []).some((g) => { if (g.to === "allies") return Object.values(s.actors).some((u) => u.id !== a.id && live(u) && u.side === a.side && Math.max(Math.abs(u.x - a.x), Math.abs(u.y - a.y)) <= (d.area?.radius ?? 2) && !benefitsLocked(s, u) && !u.states?.[g.thematic?.[u.character] || g.id]);
        const to = g.to === "self" ? a : t; return !!to && !(to.side === a.side && benefitsLocked(s, to)) && !to.states?.[g.thematic?.[to.character] || g.id]; });
      return breaks || grants ? w : 0;
    }

    // ── Reveal.
    function observed(s, observer, target) {
      each(target, (st, def) => {
        if (!def.hidden || st.revealed.includes(observer.side) || traceState(def.id) || ["spoken", "heard"].includes(def.id)) return;
        st.revealed.push(observer.side);
        if (def.id === "latent") {
          syncOffers(s);
          if (observer.side === "player") {
            const cue = abOf("quietInstruction")?.cureChoices?.[st.cue] || st.cue;
            log(s, { kind: "state", actor: observer.id, target: target.id, text: `${observer.name} sees a latent order in ${target.name}. Cue: ${cue}.` });
          }
          return;
        }
        log(s, { kind: "state", actor: observer.id, target: target.id, text: `${observer.name} sees that ${target.name} is ${def.name}.`, why: def.why ? [def.why] : [] });
      });
    }
    function visibleTo(s, unit, side) {
      const out = [];
      each(unit, (st, def) => { if (!traceState(def.id) && !["spoken", "heard"].includes(def.id) && (!def.hidden || def.id !== "latent" && unit.side === side || st.revealed.includes(side))) out.push({ id: def.id, name: def.name, text: def.text, count: st.count }); });
      return out;
    }

    return { States: { conditionCount, traceTarget, traceResolve, markTrace, refreshMarkTraces, cureTarget, cureResolve, cureBill, relicClaim, goldFind, goldBlockedHere, benefitsLocked, seizeRelic, statusOver, huntSurvey, huntTarget, huntResolve, quineObserver, paradoxRecord, paradoxResolve, paradoxTurnEnd, paradoxOffer, forkHorns, paradoxPayHorn, relicPathAt, sunWardOpen, sunWardPrimed, grant, remove, refuses, refusesAbility, refusesKind, blocksAll, damageMods, afterHit, turnStart, roundEnd, afterAction, battleStart, aiValue, beforeDefeat, healed, breakFor, observed, visibleTo, defOf, holdBack, anySide, anySideOf: ANY_SIDE, unmasks, traitIgnored, RESTRAINT } };
  })();
});
