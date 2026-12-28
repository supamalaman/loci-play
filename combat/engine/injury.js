"use strict";
// Body-part injuries: head, arms, legs (Mala, 2026-10-27; spec INJURY, sim 21/21) and the torso (Mala, 2026-12-23; R-20261223-29).
// Overflow violence (one hit ≥25% maxLF) and aimed Strikes wound zones; wounds change
// options, not just numbers. Grades: wounded (effect + bleed 1) → maimed (bigger + bleed 2).
// MEND downgrades one grade, TEND stabilizes (stops bleed, keeps effects), rest heals the
// merely wounded at battle end; maimed needs MEND twice. Injuries persist past the battle.
// A part of the Concept Combat engine: engine.js installs it with the host object H.
// The pure half (no log, no rolls that matter) also ships standalone as
// ConceptCombatInjury (browser) / require().pure (node), because engine.js is
// under a hard char cap and cannot host the settle/load call sites:
//
//   fresh(saved)            → clean record, or a validated load from a saved one
//   begin(a, ch, opts)      → create-time seed (enemies always fresh)
//   gradeOf(a, zone)        → 0|1|2 (missing record reads all-zero: summons, clones, wilds)
//   woundedZones(a)         → zones holding an injury
//   maimedCount(a)          → zones at grade 2
//   bleedOf(s, a)           → LF the wounds drip at turn start (0 when stabilized)
//   settle(s)               → battle-end rest + per-character records for the account
//   moveBudget(s, a, base, flies) → legs through the move floor (wounded −1 to min 0; maimed 0; a flier ignores it; the installed half passes flies itself)
//   capOf(s, a)             → the most LF a can hold now: the full maximum less a hurt torso's cut, never under 1. Worked out from the
//                             wound each time and never stored, so forms, growth and summons may rewrite maxLF freely
//   holdCaps(s)             → trims every body to capOf and returns what each lost; apply() runs it last (settleCaps)
//   observeNotes(s, a, t)   → free wound details, newly-changed only
//   aimHeld(s, t)           → true while no aimed hit may injure t again (R-20261213-48, -50): the round and t's own turn must both have passed.
//                             The Somatic Colossus keeps this limit for every wound, not only aimed ones (R-20261223-30)
//   aimHeldText(t)          → the line that refuses an aimed Strike or shot, shared by the engine and the Strike menu
// Installed half (needs H): wound, overflow, bleedTick, downgrade, ease, stabilize.
(function (root) {
  const ZONES = ["head", "arms", "legs", "torso"];
  const NAMES = { head: "head", arms: "arms", legs: "legs", torso: "torso" };
  const WHOLE = () => ({ g: 0, s: false, c: 0 });
  const R = (s) => s.rules.injury || {};
  const FRESH = () => Object.fromEntries(ZONES.map((z) => [z, WHOLE()]));
  function fresh(saved) {
    const f = FRESH();
    if (saved) for (const z of ZONES) if (saved[z] && typeof saved[z].g === "number" && saved[z].g > 0)
      f[z] = { g: Math.max(1, Math.min(2, saved[z].g)), s: !!saved[z].s, c: saved[z].c || 0 };
    return f;
  }
  const begin = (a, ch, opts) => fresh((a.side || ch.side) === "player" ? (opts.injuries || {})[a.character] : null);
  const gradeOf = (a, zone) => a?.injuries?.[zone]?.g || 0;
  const woundedZones = (a) => ZONES.filter((z) => gradeOf(a, z) > 0);
  const maimedCount = (a) => ZONES.filter((z) => gradeOf(a, z) === 2).length;
  function capOf(s, a) {
    const full = a?.maxLF || 0, g = gradeOf(a, "torso");
    if (!g || !full) return full;
    return Math.max(1, full - Math.round(full * (g === 2 ? (R(s).torsoMaimedCut ?? 0.25) : (R(s).torsoWoundedCut ?? 0.1))));
  }
  function holdCaps(s) {
    const lost = [];
    for (const a of Object.values(s.actors)) {
      if (a.defeated || !gradeOf(a, "torso")) continue;
      const cap = capOf(s, a);
      if (a.lf > cap) { lost.push({ id: a.id, name: a.name, n: a.lf - cap, cap }); a.lf = cap; }
    }
    return lost;
  }
  function bleedOf(s, a) {
    const r = R(s);
    return ZONES.reduce((n, z) => { const w = a?.injuries?.[z]; if (!w || !w.g || w.s) return n; return n + (w.g === 2 ? (r.bleedMaimed ?? 2) : (r.bleedWounded ?? 1)); }, 0);
  }
  function restOne(w) {
    if (w.g === 1 && w.s) return { g: 0, s: false, c: 0 };   // stabilized wounded heals
    if (w.g === 1 && !w.s) return w.c >= 1 ? { g: 0, s: false, c: 0 } : { g: 1, s: false, c: w.c + 1 };   // flesh knits a battle later
    return w;   // maimed never heals by rest
  }
  function settle(s, prior = {}) {
    const records = JSON.parse(JSON.stringify(prior));   // return fix 2026-10-30: merge, never overwrite — the absent keep their wounds
    const fought = {}, seen = new Set();
    for (const a of Object.values(s.actors)) {
      if (!(a.character && a.side === "player" && !a.summon && !a.communed && !a.notArrived)) continue;
      if (a.form?.own?.injuries) a.injuries = a.form.own.injuries;   // the Somatic Colossus: the account keeps the fighter's own wounds, never the form's
      seen.add(a.character);
      if (!woundedZones(a).length) continue;
      for (const z of ZONES) a.injuries[z] = restOne(a.injuries[z] || WHOLE());   // a body from before the torso has no torso record
      if (!woundedZones(a).length) continue;
      const rec = (fought[a.character] ||= FRESH());
      for (const z of ZONES) if (gradeOf(a, z) > (rec[z].g || 0)) rec[z] = { ...a.injuries[z] };   // same-character allies merge worst-first
    }
    for (const c of seen) { if (fought[c]) records[c] = fought[c]; else delete records[c]; }   // the fought rewrite their record (a healed zone leaves it); the absent are untouched
    return records;
  }
  function moveBudget(s, a, base, flies = false) {
    if (flies) return base;   // anything that flies ignores leg wounds (Mala, 2026-10-31)
    const g = gradeOf(a, "legs");
    if (g === 2) return 0;
    if (g === 1) return Math.max(0, base - (R(s).legsWoundedMove ?? 1));
    return base;
  }
  const SIGNS = { head: ["dazed, slow to answer", "badly dazed, barely answering"], arms: ["one-armed guard", "badly mauled guard"], legs: ["limping", "badly limping"], torso: ["guarding their ribs", "doubled over, short of breath"] };
  function observeNotes(s, a, t) {
    const zones = woundedZones(t);
    if (!zones.length) return [];
    const sig = zones.map((z) => `${z}${gradeOf(t, z)}`).join(",");
    s.injuryNoticed ||= {};
    const seen = (s.injuryNoticed[a.id] ||= {});
    if (seen[t.id] === sig) return [];
    seen[t.id] = sig;
    return zones.map((z) => `${t.name} is ${SIGNS[z][gradeOf(t, z) - 1]}.`);
  }
  // One aimed wound a round, in any zone and from anyone, and the wounded unit gets a turn before the next.
  const aimHeld = (s, t) => { const w = t?.aimedWound; return !!w && !(s.round > w.round && (t.ownerTurns || 0) > w.turns); };
  const aimHeldText = (t) => `Not yet: ${t.name} was just hurt. One ${t.form?.worn ? "" : "aimed "}wound a round, and they get a turn first.`;
  const pure = { aimHeld, aimHeldText, ZONES, fresh, begin, gradeOf, woundedZones, maimedCount, capOf, holdCaps, bleedOf, settle, moveBudget, observeNotes };
  function install(H) {
    return (function () {
      const ensure = (a) => { a.injuries ||= FRESH(); for (const z of ZONES) a.injuries[z] ||= WHOLE(); return a.injuries; };   // a body from before the torso gains the record
      const gradeName = (g) => (g === 2 ? "maimed" : "wounded");
      function wound(s, src, tgt, zone, cause, sameBlow = false) {
        if (!tgt || tgt.defeated || !s.actors[tgt.id] || tgt.wild || tgt.awakened) return null;   // a woken structure has no body to wound (tsukumogami contact)
        if (!ZONES.includes(zone)) return null;
        const w = ensure(tgt)[zone];
        const worn = !!tgt.form?.worn, once = cause === "called" || worn;   // the Somatic Colossus: one wound a round from anything, so two heavy blows can't break it early
        if (once && aimHeld(s, tgt)) {   // an intercept can move an aimed hit onto a unit that was just hurt: the blow lands, the injury does not
          if (worn && !sameBlow) H.log(s, { kind: "injury", actor: src?.id || null, target: tgt.id, text: `The blow lands, but the ${tgt.form.name} was only just hurt: no new wound.`, why: ["One wound a round, from anything, and it gets a turn first."] });
          return null;
        }
        if (w.g >= 2) { H.log(s, { kind: "injury", actor: src?.id || null, target: tgt.id, text: `${src?.name || "The blow"} finds ${tgt.name}'s ${NAMES[zone]} already ruined: nothing new to break.`, why: ["A maimed zone holds no worse injury."] }); return null; }
        w.g = Math.min(2, w.g + (H.TitanSlayer?.wounds(s, src, tgt, zone, cause) || 1)); w.s = false; w.c = 0;   // the Titan-Slayer Mech's aimed shot maims a Colossus's limb at once
        if (once) tgt.aimedWound = { round: s.round, turns: tgt.ownerTurns || 0 };
        if (zone === "head" && tgt.focus) { tgt.focus = null; H.log(s, { kind: "injury", actor: src?.id || null, target: tgt.id, text: `${tgt.name}'s concentration shatters with the blow to the head: held Focus drops.` }); }
        if (zone === "torso") {   // the cost is LF, not options: say how much they can hold now
          const cap = capOf(s, tgt), n = Math.max(0, tgt.lf - cap); tgt.lf -= n;
          H.log(s, { kind: "injury", actor: src?.id || null, target: tgt.id, text: `${src?.name || "The blow"} ${w.g === 2 ? "maims" : "wounds"} ${tgt.name}'s torso (${cause === "called" ? "a called shot" : "overflow violence"}): ${gradeName(w.g)}.`, why: [`${tgt.name} can hold ${cap} of ${tgt.maxLF} LF until it heals${n ? `, and ${n} LF is lost` : ""}. MEND downgrades, TEND steadies the bleeding.`] });
          return w.g;
        }
        H.log(s, { kind: "injury", actor: src?.id || null, target: tgt.id, text: `${src?.name || "The blow"} ${w.g === 2 ? "maims" : "wounds"} ${tgt.name}'s ${NAMES[zone]} (${cause === "called" ? "a called shot" : "overflow violence"}): ${gradeName(w.g)}.`, why: [`${tgt.name}'s ${NAMES[zone]} is ${gradeName(w.g)}${w.g === 2 ? " — the options there are gone" : ""}. MEND downgrades, TEND steadies the bleeding.`] });
        H.TitanSlayer?.shock(s, src, tgt, zone, cause);
        if ((zone === "arms" || zone === "legs") && H.hasTrait?.(tgt, "compartmentalizedPhysiology") && !tgt.compartmentalizedUsed) {
          w.s = true; tgt.compartmentalizedUsed = true;
          H.log(s, { kind: "injury", actor: tgt.id, target: tgt.id, text: `${tgt.name}'s Compartmentalized Physiology stabilises the ${NAMES[zone]} wound (no bleed).` });
        }
        return w.g;
      }
      // A heavy blow's extra force (R-20261223-29). Aimed, it goes into the torso, and a blow aimed at the torso is already there. Not aimed,
      // it finds the torso half the time and the arms or the legs a quarter each; the head is hurt only by aiming. The share is of the full
      // maximum, so a hurt torso never makes the next blow easier.
      function overflow(s, src, tgt, dealt, aim = null) {
        if (!tgt || tgt.defeated || dealt <= 0 || !s.actors[tgt.id] || tgt.wild || tgt.awakened) return null;
        const share = R(s).overflowShare ?? 0.25;
        if (dealt < (tgt.maxLF || 1) * share) return null;
        if (aim === "torso") return null;
        if (aim) return wound(s, src, tgt, "torso", "overflow", true);   // the aimed half of this blow has already said what it did
        s.injuryN = (s.injuryN || 0) + 1;
        const roll = H.seededChance(`${s.seed}:injury:${tgt.id}:${s.injuryN}`);
        const zone = roll < 0.5 ? "torso" : roll < 0.75 ? "arms" : "legs";
        return wound(s, src, tgt, zone, "overflow");
      }
      function bleedTick(s, a) {
        const n = bleedOf(s, a);
        if (!n || !a || a.defeated) return false;
        const toonFloor = (typeof module === "object" && module.exports ? (() => { try { return require("../animated-body/animated-body.js"); } catch { return null; } })() : globalThis.ConceptCombatAnimatedBody)?.bleedFloor?.(s, a, { hasTrait: H.hasTrait }) || 0;   // Animated Body (R-20261122-44): a cartoon bleeds but is not finished, except in an orgonite field
        const lfBefore = a.lf;
        a.lf = Math.max(H.summonRules?.Tandem?.unbound(a) ? 1 : toonFloor, a.lf - n);   // Tandem T2c: a Trial's unbound tandem bleeds but is never finished
        H.log(s, { kind: "bleed", actor: a.id, amount: n, tiles: [[a.x, a.y]], text: `${a.name} bleeds from their wounds (−${n} LF).` });
        H.concentrationCheck?.(s, a, lfBefore - a.lf);   // the LF actually lost: a tick held at a floor costs nothing, so nothing rolls (Heirlooms II HW1 own pass)
        if (a.lf <= 0 && !H.States?.beforeDefeat(s, a, H)) {   // Reconstitution D7 (R-20261115-02): bleeding out routes through the same beforeDefeat call as the hit gate
          a.defeated = true; H.log(s, { kind: "defeat", target: a.id, text: `${a.name} bleeds out from their wounds.` }); H.pactLeave?.(s, a); 
          { const Spirit = (typeof module === "object" && module.exports ? require("../spirit/spirit.js") : globalThis.ConceptCombatSpirit) || null; Spirit?.onDeath?.(s, a, null, H); }   // group spirit: a bleed-out is a fall like any other
          { const OD = typeof module === "object" && module.exports ? require("../spirit/orders.js") : globalThis.ConceptCombatOrders; OD?.onDeath?.(s, a, H); }   // admiration: the first fall, an adjacent loss, an ordered fall
          H.checkOutcome(s); return true;
        }
        return false;
      }
      const TIEBREAK = { legs: 0, arms: 1, head: 2, torso: 3 };
      const worst = (t) => woundedZones(t).sort((p, q) => gradeOf(t, q) - gradeOf(t, p) || TIEBREAK[p] - TIEBREAK[q])[0] || null;
      // Anything that clears a debuff clears an injury (Mala, R-20261213-45). A clear of one thing calls this when it found no status to
      // remove: the worst injury eases one step. A clear of everything passes `all`: every zone is whole. Returns the zones it eased.
      function ease(s, by, t, all = false) {
        if (!t || t.defeated) return [];
        if (all && t.form?.own?.injuries) t.form.own.injuries = FRESH();   // the wounds waiting under the Somatic Colossus are cleared too
        const zones = all ? woundedZones(t) : [worst(t)].filter(Boolean);
        for (const z of zones) {
          const w = t.injuries[z]; w.g = all ? 0 : w.g - 1;
          if (w.g <= 0) t.injuries[z] = { g: 0, s: false, c: 0 };
          H.log(s, { kind: "heal", actor: by?.id || null, target: t.id, text: `${t.name}'s ${NAMES[z]} eases: ${w.g > 0 ? gradeName(w.g) : "healed"}.` });
        }
        return zones;
      }
      function downgrade(s, a, t, zone) {
        const zones = woundedZones(t);
        if (!zones.length) return null;
        const pick = (zone && zones.includes(zone)) ? zone : worst(t);
        const w = ensure(t)[pick];
        w.g -= 1;
        if (w.g <= 0) { t.injuries[pick] = { g: 0, s: false, c: 0 }; H.log(s, { kind: "heal", actor: a.id, target: t.id, text: `${t.name}'s ${NAMES[pick]} knits whole under ${a.name}'s care.` }); return { zone: pick, grade: 0 }; }
        H.log(s, { kind: "heal", actor: a.id, target: t.id, text: `${a.name} works over ${t.name}'s ${NAMES[pick]}: maimed → wounded.` });
        return { zone: pick, grade: w.g };
      }
      function stabilize(s, a, t) {
        const zones = woundedZones(t).filter((z) => !t.injuries[z].s);
        if (!zones.length) return null;
        for (const z of zones) t.injuries[z].s = true;
        s.tendRaised ||= {}; s.tendRaised[t.id] = 1;   // the stabilized flag shares TEND's once-each clock
        H.log(s, { kind: "verb", verb: 9, actor: a.id, target: t.id, text: `${a.name} steadies ${t.name}: the bleeding stops, the wounds stay. (${zones.map((z) => NAMES[z]).join(", ")})` });
        return zones;
      }
      // The last thing an action does: whatever was healed, a hurt torso holds no more than its cap, and the log says what was lost.
      function settleCaps(s) {
        for (const x of holdCaps(s)) H.log(s, { kind: "injury", actor: null, target: x.id, text: `${x.name}'s hurt torso holds no more than ${x.cap} LF: ${x.n} LF is lost.` });
      }
      // Legs and the dodge (Mala, 2026-10-31): wounded legs shorten the dodge step by the same 1; maimed legs leave a one-tile dodge at
      // double cost (the middle ground between no dodge and a full one). Fliers ignore it all.
      const flier = (a) => !!H.ClassRuntime?.flies?.(a);
      const legsMove = (s, a, base) => pure.moveBudget(s, a, base, flier(a));
      function dodgeReachBase(s, d) {
        const base = s.rules.repositionTiles;
        if (flier(d) || gradeOf(d, "legs") === 0) return base;
        return gradeOf(d, "legs") === 2 ? Math.min(base, R(s).legsMaimedDodgeTiles ?? 1) : Math.max(0, base - (R(s).legsWoundedMove ?? 1));
      }
      const dodgeReach = (s, d) => dodgeReachBase(s, d) + (H.speedReach?.(s, d) || 0);   // True Super Speed SS2: a blurred unit dodges 2 tiles farther
      const dodgeCost = (s, d, cost) => (!flier(d) && gradeOf(d, "legs") === 2 ? cost * (R(s).legsMaimedDodgeMult ?? 2) : cost);
      return { Injury: { ...pure, moveBudget: legsMove, dodgeReach, dodgeCost, wound, overflow, bleedTick, downgrade, ease, stabilize, settleCaps } };
    })();
  }
  if (typeof module === "object" && module.exports) { module.exports = install; module.exports.pure = pure; }
  else { (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).injury = install; root.ConceptCombatInjury = pure; }
})(typeof self !== "undefined" ? self : this);
