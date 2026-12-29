"use strict";
// Hero/villain factions (Mala, 2026-10-21; muse/factions/SPEC.md).
// Heroes only fight villains; villains fight everyone but hate heroes more
// (hate scores targets, it doesn't gate them).
// A part of the Concept Combat engine: engine.js installs it with the host object H
// and merges what it hands back. New file, not split out: the faction attitudes.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).factions = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  return (function () {
    const { log } = H;
    const Bonds = typeof module === "object" && module.exports ? require("../bonds/bonds.js") : (typeof self !== "undefined" ? self : this).ConceptCombatBonds;
    const Factions = {
      isHero: (u) => !!u && u.side === "hero",
      isVillain: (u) => !!u && u.side === "villain",
      hostileTo(s) { return s.factionHostile?.heroTo || []; },
      // Crew feuds (docs/ramayana-faction.md, Mala 2026-10-23): units whose crews are paired in rules.factions.feuds are always at war,
      // whatever side either stands on, and each prefers the other house as a target. A crew is the character's `subfaction`.
      crewOf: (u) => H.C.characters?.[u?.character]?.subfaction || null,
      // CS5: allegiance still uses crewOf. A personal score belongs to one Independent, never to the faction.
      standingKey(u) {
        const ch = H.C.characters?.[u?.character];
        return ch?.subfaction === "rogues" ? ch.standingKey || null : ch?.subfaction || null;
      },
      feudBetween(rules, crewA, crewB) { return !!crewA && !!crewB && (rules?.factions?.feuds || []).some(([x, y]) => (x === crewA && y === crewB) || (x === crewB && y === crewA)); },
      feud(s, a, t) { return !!a && !!t && Factions.feudBetween(s.rules, Factions.crewOf(a), Factions.crewOf(t)); },
      // Builders (Muse's review, docs/ramayana-faction.md §2a): every builder asks the same question before seating someone.
      // fits(rules, character, sideCharacters): may this character stand on a side with these characters?
      crewOfChar: (id) => H.C.characters?.[id]?.subfaction || null,
      fits(rules, id, side) { return !(side || []).some((o) => Factions.feudBetween(rules, Factions.crewOfChar(id), Factions.crewOfChar(o))); },
      // Keep roster order and the caller's roll stream. The opening draw happens after the objective roll.
      startingAlly({ mainCharacter, crewRep }, roster, participants, roll, note, reserved = null) {
        const pool = ["arantxa", "archivist", ...roster].filter((id) => id !== mainCharacter && !reserved?.has(id) && Factions.fits(H.C.rules, id, [mainCharacter]));
        if (H.RandomEvents?.favoredAlly) return H.RandomEvents.favoredAlly(H.C, mainCharacter, pool, participants, roll, crewRep, note);
        return roll(100) < 35 ? pool[roll(pool.length)] : null;
      },
      // The random roster's first `n` become one side: reorder it so they can stand together. A character who cannot is moved
      // later, in order, so nothing else moves; with no feuding crews in the roster the order is untouched.
      feudSafe(rules, roster, n = 4) {
        const head = [], rest = [];
        for (const id of roster) (head.length < n && Factions.fits(rules, id, head) ? head : rest).push(id);
        roster.splice(0, roster.length, ...head, ...rest);
        return roster;
      },
      // A battle cannot seat two feuding crews on one side. Returns the first offending pair of characters, or null.
      feudOnOneSide(rules, members) {
        for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
          const a = members[i], b = members[j];
          if (a.side === b.side && Factions.feudBetween(rules, H.C.characters?.[a.character]?.subfaction, H.C.characters?.[b.character]?.subfaction)) return [a.character, b.character];
        }
        return null;
      },
      atWar(s, a, t) {
        if (!a || !t) return true;
        if (Factions.feud(s, a, t)) return true;
        if (a.side === "hero") return t.side === "villain" || Factions.hostileTo(s).includes(t.side);
        return true;
      },
      blocked(s, src, tgt) {
        if (Factions.feud(s, src, tgt)) return false;
        return !!src && !!tgt && src.id !== tgt.id && src.side === "hero" && tgt.side !== "villain" && !Factions.hostileTo(s).includes(tgt.side);
      },
      hate(s, a, t) {
        const base = Factions.feud(s, a, t) ? s.rules.factions?.feudHate ?? s.rules.factions?.villainHate ?? 2   // its own number (Muse F5), defaulting to the villains' weight
          : a?.side === "villain" && t?.side === "hero" ? s.rules.factions?.villainHate ?? 2 : 1;
        return base * Factions.rivalry(s, a, t) * Factions.grudge(s, a, t);
      },
      // Crew standing CS4 (claude-crew-standing-spec section 6, R-20261211-10): a foe whose crew thinks badly enough of the player
      // (an Independent: whose own opinion is that low) counts hurting the main character for more. A choice, never extra damage.
      // Nobody else is named: not an ally, a summon or a copy. No standing in the battle reads neutral, so practice has no grudge.
      grudge(s, a, t) {
        const G = s.rules?.crewStanding?.grudge, key = G && t?.id === "player" && a?.side !== t.side ? Factions.standingKey(a) : null;
        return key && H.Rep.repOf(s, key) <= G.at ? G.mul : 1;
      },
      // Rivalrous (Mala, 2026-10-24): a character may name rivals (`rivals: [characterId]`); a rivalrous unit's hostility toward a
      // named rival on the field is multiplied by rules.factions.rivalHate. Surpanakha's rival is Sita.
      rivalOf: (a, t) => !!t && (H.C.characters?.[a?.character]?.rivals || []).includes(t.character),
      // Valence (Mala, 2026-10-20 "attachment and grief", muse/ritual-burial/SPEC.md; first used by counsel, 2026-10-24): how
      // strongly a unit is attached to another, toward (+) or against (-). Only the strength, never a relationship label. Shared
      // by everyone; the Love concept will do more with it. Sources: a max-friendship bond +3, authored `attachments`
      // ({ characterId: n } on the character), the same crew +1, each shared trait +1, each trait pair that synergizes +1 or
      // counters -1 (insight traitDynamics), a feud -2, a named rival -2. Clamped to [-5, 5].
      // Bonds B2a (claude-bonds-spec 1.3, R-20261122-46): the player's bond with a character, by rank (rules.factions.bondValence:
      // Close +1, Allied +2, Full Bond +3), between the player's unit and that character's own unit, never a copy, summon or clone.
      // s.bondRanks comes from the account at battle start (spirit/orders.js carryOpts, engine/ledgers.js carryOrder); a test
      // battle or a practice battle has none and reads 0.
      bondValence(s, a, b) {
        const ranks = s?.bondRanks; if (!ranks || !a || !b) return 0;
        const other = a.id === "player" ? b : b.id === "player" ? a : null;
        if (!other || other.id === "player" || other.clone || other.mirrorOf || other.soulOf || other.summon) return 0;
        const rank = ranks[other.character] || 0, table = s.rules?.factions?.bondValence || [];
        return Number.isFinite(table[rank]) ? table[rank] : 0;
      },
      valence(s, a, b, opts) {
        if (!a || !b || a.id === b.id) return 0;
        const ids = (u) => [...new Set((u.traits || []).map((x) => x?.id ?? x))], ta = ids(a), tb = ids(b);
        let v = Math.max(Bonds?.maxFriends?.(a, b) ? 3 : 0, Factions.bondValence(s, a, b)) + (H.C.characters?.[a.character]?.attachments?.[b.character] || 0);   // Bonds B2a: the larger of max friendship and the player's bond, never both (spec 1.3)
        if (Factions.crewOf(a) && Factions.crewOf(a) === Factions.crewOf(b)) v += 1;
        v += ta.filter((t) => tb.includes(t)).length;
        for (const t of ta) { const d = H.insightRules?.dynamicsOf?.(t); if (d) for (const u of tb) v += (d.synergies.includes(u) ? 1 : 0) - (d.counters.includes(u) ? 1 : 0); }
        if (Factions.feud(s, a, b)) v -= 2;
        if (Factions.rivalOf(a, b)) v -= 2;
        if (!opts?.noMeal) { const mb = s?.valenceBonus?.[`${a.id}>${b.id}`]; if (Number.isFinite(mb)) v += mb; }   // Chef W4 (CHEF.md 3e): directional meal warmth, clamp [-5, 5] kept
        return Math.max(-5, Math.min(5, v));
      },
      // Rivals meet (Mala, 2026-10-24: "thats a cool idea build it"): the first time a rivalrous unit and its named rival both stand
      // on the field, one log line. Checked at battle start and every turn start (a late arrival counts); a concealed unit on either
      // side waits until it shows, so the line never gives a hidden unit away.
      rivalsMeet(s) {
        const shown = (u) => u && !u.defeated && !u.notArrived && !H.Stealth?.concealed?.(u), seen = (s.rivalsSeen ||= []);
        for (const a of Object.values(s.actors)) {
          if (!shown(a) || !(a.traits || []).some((x) => (x?.id ?? x) === "rivalrous")) continue;
          for (const t of Object.values(s.actors)) {
            if (!shown(t) || !Factions.rivalOf(a, t) || seen.includes(`${a.id}>${t.id}`)) continue;
            const mutual = (t.traits || []).some((x) => (x?.id ?? x) === "rivalrous") && Factions.rivalOf(t, a);   // one line for a mutual pair
            seen.push(`${a.id}>${t.id}`); if (mutual) seen.push(`${t.id}>${a.id}`);
            log(s, { kind: "rival", actor: a.id, target: t.id, tiles: [[a.x, a.y], [t.x, t.y]],
              text: mutual ? `${a.name} and ${t.name} meet as rivals.` : `${a.name} has found a rival: ${t.name}.`,
              why: ["Rivalrous: while both are on the field, the rival draws double hostility."] });
          }
        }
      },
      rivalry(s, a, t) {
        return Factions.rivalOf(a, t) && !t.defeated && (a.traits || []).some((x) => (x?.id ?? x) === "rivalrous") ? s.rules.factions?.rivalHate ?? 2 : 1;
      },
      // Mala, 2026-10-21: attack any faction and it turns hostile to you — heroes included.
      // Villains need no book (they already fight everyone); same-side and hero-on-hero never record.
      attacked(s, src, tgt) {
        if (!src || !tgt || src.id === tgt.id || !s.actors[src.id] || src.side === tgt.side || src.side === "hero" || src.side === "villain" || tgt.side !== "hero" || s.preview) return;
        const book = (s.factionHostile ||= { heroTo: [] });
        if (!book.heroTo.includes(src.side)) {
          book.heroTo.push(src.side);
          log(s, { kind: "faction", actor: tgt.id, target: src.id, text: `${src.name} attacks ${tgt.name}: the heroes are now hostile to the ${src.side} side.`, why: ["Attack any faction and it turns hostile to you — heroes included. They still never hold the battle open."] });
        }
      },
    };
    // Faction stance (Mala, 2026-10-24): what the rings and labels show. Same side is allied;
    // otherwise the subject is the viewer's enemy iff it is at war with them — the same four-gate
    // chain the AI and damage use (PostHuman, Civilian, Visitors, Factions). Passers-by (the
    // Tourist, Pip) are never anyone's enemy. Truces and parley are temporary states, not stance, so they do not move the ring.
    function stanceFor(s, viewer, subject) {
      if (!viewer || !subject) return "neutral";
      if (viewer.id === subject.id || subject.side === viewer.side) return "ally";
      if (subject.side === "bystander" || viewer.side === "bystander" || H.Tourist?.is(subject) || H.Tourist?.is(viewer)) return "neutral";
      const war = (H.PostHuman?.atWar(s, subject, viewer) ?? true) && H.Civilian.atWar(s, subject, viewer)
        && (H.Visitors?.atWar(s, subject, viewer) ?? true) && Factions.atWar(s, subject, viewer);
      return war ? "enemy" : "neutral";
    }
    function hostileSidesFor(s, subject) {
      if (!subject) return [];
      const sides = new Set();
      for (const u of Object.values(s.actors)) if (!u.defeated && u.side !== subject.side) sides.add(u.side);
      return [...sides].filter((side) => {
        const v = Object.values(s.actors).find((u) => !u.defeated && u.side === side);
        return v && stanceFor(s, v, subject) === "enemy";
      });
    }
    // Perks S1a / Chef W4: Parley.valenceAdd reads Factions.valence (natural + meal valenceBonus; opts.noMeal excludes meal share in secret fights, R-20261125-11).
    if (H.Parley?.useValence) H.Parley.useValence((s, a, b, opts) => Factions.valence(s, a, b, opts));
    // Reputation R3 (R-20261122-21): terms read the listener's crew and how it thinks of the player.
    if (H.Parley?.useStanding) H.Parley.useStanding((s, u) => { const id = Factions.crewOf(u), crew = id && H.C.subfactions?.[id]; return crew && H.Rep ? { crew: crew.name, standing: H.Rep.repOf(s, id) } : null; });
    // Scenario afterCreate (SCENARIOS.md slice 5): place authored customers before the first turn (Market Day, Hostage Hall), then the scenario's own hook. Moved here from engine.js at merge (engine cap).
    function scenarioCivilians(s, opts) {
      if (s.mirror) s.mirror.salvagePicked = 0;   // SC17 salvage count starts at zero (slice 4; moved from engine.js at merge, engine cap)
      if (Array.isArray(opts.civilians)) for (const c of opts.civilians) H.Civilian.present(s, c);
      if (Number.isInteger(opts.summonSlots) && opts.summonSlots > 0 && s.actors.player) s.actors.player.summonSlots = opts.summonSlots;   // C2t (R-20261206-14): a teaching battle's extra summon slots, this battle only
      if (typeof opts.lendForm === "string" && s.actors.player) s.actors.player.lentForm = opts.lendForm;   // the Somatic Colossus, for this battle (engine/colossus.js); nothing is written to the account
      if (Array.isArray(opts.lendSummons) && s.actors.player) s.actors.player.lentSummons = opts.lendSummons.slice();   // Tandem T2b: a teaching scenario lends a summon for this battle (summons.js familiarSet)
      if (typeof opts.answerTeach === "string" && opts.answerTeach) s.answerTeach = opts.answerTeach;   // Tandem T5b: a teaching scenario lets its lent tandem show the Answer (never written to the account)
      if (opts.lendVouch && typeof opts.lendVouch === "object" && typeof opts.lendVouch.id === "string") s.bondVouches = [...(s.bondVouches || []).filter((v) => v.id !== opts.lendVouch.id), { ...opts.lendVouch, lent: true }];   // Bonds B6 teaching: a pact lent for this battle (nothing is written to the account; account.js settleCourt skips it)
      if (opts.stageHearing) H.Courtroom?.stageHearing?.(s, H, opts.stageHearing);   // Bonds B6 teaching: court opens on the player before the first round (law/courtroom.js stageHearing)
      H.summonRules?.Trial?.battleStart(s, opts, H);   // Tandem T2c: a failed Trial's price, the free first call, and the unbound tandem of a Trial battle (summons/tandem-trial.js)
      if (typeof opts.afterCreate === "function") opts.afterCreate(s, { placeCivilian: (spec) => H.Civilian.present(s, spec) });
      if (opts.scenarioBattle === "theOpenDoor") { const G = typeof module === "object" && module.exports ? require("../guests/guests.js") : globalThis.ConceptCombatGuests; G?.openDoor?.(s, H); }   // SH4 teaching: The Open Door starts with her table full (kept out of engine.js for the size cap)
    if (opts.scenarioBattle === "theDivineEmissary") s.divineAdapt = { counts: {} };   // Room of Trials RT1b (R-20261127-19): the chamber Trial starts with a clean adaptation store; the battle state carries it, so leaving or failing ends it with nothing learned
      if (opts.scenarioBattle === "courtIsInSession") {
        // M3 starts on a posted Statute. Let the normal cast choose a delivery from this player's kit.
        // No count or trial is staged. The player can still leave the zone without breaking the law.
        const mag = Object.values(s.actors).find((a) => a.side === "enemy" && a.character === "magistrate" && !a.defeated);
        const player = s.actors.player, law = H.ClassRuntime?.law;
        if (mag && player && law) {
          const ctx = H.classH(), cast = law.target(s, mag, { id: "statute" }, player.x, player.y, ctx);
          if (cast?.ok) law.resolve(s, mag, { ability: "statute", tiles: cast.tiles }, ctx);
        }
      }
    if (opts.scenarioBattle === "theRingOfLaw") {
      const mag = Object.values(s.actors).find((u) => u && u.side === "enemy" && !u.defeated && u.primary === "laws_of_gods_of_men");
      if (mag && H.Auras) {
        mag.ultimateCharge = Math.max(mag.ultimateCharge || 0, 60);
        H.Auras.activate(s, mag, H.auraH());
        if (mag.status?.commandment) mag.status.commandment.named = "line";
        if (mag.aura) mag.aura.named = "line";
      }
    }
    }
    // SC17 salvage (slice 4): a pickup by a player-side unit counts toward Salvage Run's n. Moved here from engine.js at merge (engine cap).
    function scenarioPickup(s, unit, got) {
      if (s.mirror && got.event?.kind === "pickup" && unit.side === "player") s.mirror.salvagePicked = (s.mirror.salvagePicked || 0) + 1;
      // Treasure Hunter (TH1), Finder's Keepers: the first time each battle someone on the other side picks up treasure he dropped or cut loose, he gains +1 Inspiration.
      const took = got.event?.kind === "pickup" || got.event?.kind === "reclaim";   // reclaim: the owner of a seized relic stepped back onto it (TD1, states.js relicReclaim)
      const dropper = took ? s.actors?.[s.relicDrops?.[got.event.id]] : null;
      if (took && s.relicDrops) delete s.relicDrops[got.event.id];   // taken by anyone: the id may be handed to a later pickup, which must not read as his drop
      if (dropper && !dropper.defeated && dropper.side !== unit.side && H.hasTrait?.(dropper, "findersKeepers") && !dropper.findersKept) { dropper.findersKept = true; H.Inspiration?.gain?.(s, dropper, 1, `${dropper.name}: finders keepers, and somebody took the bait. +1 Inspiration.`); }
    }
    // Snail Knight K1 (R-20261201-44/-45): a Cartoon walks into a one-foe random battle on his own seed hash (rules.cartoons.rareFoe), so the
    // stream that picks the roster never moves and the Tallyman's roll is untouched; never over a boss. Moved out of engine.js (engine cap).
    function cartoonFoe(seed, foe) {
      if (!foe || foe.boss) return;
      for (const [id, r] of Object.entries(H.C.rules?.cartoons?.rareFoe || {})) {
        const h = [...id].reduce((n, ch) => Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
        if (H.C.characters[id] && ((seed ^ h) >>> 0) % r.oneIn === 0) { foe.character = id; return; }
      }
    }
    const HitSquad = typeof module === "object" && module.exports ? require("../modes/hit-squad-data.js") : (typeof self !== "undefined" ? self : this).ConceptCombatHitSquad;
    // Hit squad HS1a: a roster member walks into a one-foe random battle on its own seed hash (the Tallyman's
    // pattern, so no stream moves); never over a boss. Roster v1 in modes/hit-squad-data.js.
    const CLAIMED = new Set(["snail_knight"]);   // older rare hooks keep their seats (HS1a never overrides the Cartoon)
    // HS2: the same seating over any roster, so a called-up substitute meets on the existing
    // channel and tests can stage the substitution without touching the live ROSTER.
    function seatFromRoster(roster, seed, foe) {
      if (!foe || foe.boss || CLAIMED.has(foe.character)) return;
      for (const m of roster.members) {
        if (m.meeting !== "rareFoe" || !H.C.characters[m.character]) continue;   // the Tallyman walks the roads as a boss (engine.js); the hook seats character foes only
        const h = [...m.id].reduce((n, ch) => Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
        if (((seed ^ h) >>> 0) % m.oneIn === 0) { foe.character = m.character; foe.hitSquad = m.id; return; }
      }
    }
    function hitSquadFoe(seed, foe) {
      if (!foe || foe.boss || !HitSquad || CLAIMED.has(foe.character)) return;
      seatFromRoster(HitSquad.ROSTER, seed, foe);
    }
    // The real action checks the lead, breaker, range and cost for both callers.
    // A Grey without a legal retrieval takes the ordinary combat path.
    function hitSquadAdvise(s, a, apply) {
      if (!a.squadSpecimen || a.controller === "player" || H.Rites.capture(a)) return null;
      const act = { type: "visitorRitual", actor: a.id, target: a.squadSpecimen };
      return apply(s, act, { preview: true }).ok ? act : null;
    }
    // Hit squad HS3 (roster v2, Logs 12 and 13): the last word on a member's pick while somebody opposite holds a full bar the log
    // has announced, or owes action points after spending it. K is the picker's own tools (ai.js aiAction). It reads public state only.
    function hitSquadTape(s, act, K) {
      const R = HitSquad?.ROSTER.fullBar, a = act && s.actors[act.actor];
      if (!R || !HitSquad.isMember(a) || a.controller === "player" || a.routed || a._entrFlip || s.round > Math.max(...R.awayRounds, ...R.strikeRounds)) return act;
      const foes = Object.values(s.actors).filter((u) => !u.defeated && !u.notArrived && !u.escaped && !u.summon && !u.communed && !H.Instinct.hidden(a, u) && H.Factions.atWar(s, a, u) && u.side === "player");
      const full = foes.filter((u) => u.flowOn && (u.ultimateCharge ?? 0) >= s.rules.ultimateChargeMax);
      const after = (st, x) => { const r = K.apply(st, x, { preview: true }); return r.ok ? r.state : null; };
      if (act.type === "respond") {   // keep the reaction for the ultimate: a small blow from anybody else is taken
        if (!full.length || s.round !== R.answerRound || full.some((u) => u.id === s.pending?.attacker)) return act;
        const pass = { type: "respond", actor: a.id, response: "none" }, used = after(s, act), settle = (st) => {   // others may still owe an answer to the same blow: count them as passing
          for (let i = 0; st?.phase === "response" && i < 16; i++) { const who = st.pending.defenders.find((d) => !st.pending.responded.includes(d)); st = who && after(st, { type: "respond", actor: who, response: "none" }); }
          return st; }, left = settle(after(s, pass));
        if (!used || !left || (used.actors[a.id]?.reaction ?? 0) >= a.reaction) return act;
        const me = left.actors[a.id];
        return me && !me.defeated && a.lf - me.lf < R.spareBlow * a.maxLF ? pass : act;
      }
      if (s.phase !== "action" || s.order[s.turnIndex] !== a.id || act.type === "visitorRitual" || H.Rites?.capture(a)) return act;
      if (!full.length) {
        const owing = R.strikeRounds.includes(s.round) ? foes.filter((u) => u.flowTurns && (u.tempoDebt || 0) > 0) : [];   // flowTurns: the log has shown a full bar on them, and it is gone now
        if (!owing.length) return act;
        const near = (x, y) => Math.min(...owing.map((u) => K.dist(s, x, y, u.x, u.y)));
        if (act.type === "move" && near(...act.to) < near(a.x, a.y)) return act;   // already on the way
        const at = (c) => c.target && owing.some((u) => (Array.isArray(c.target) ? c.target[0] === u.x && c.target[1] === u.y : c.target === u.id));
        if (at(act)) return act;
        const blow = K.blows(s, a).filter((b) => at(b.act) && b.worth > 0 && after(s, b.act)).sort((x, y) => y.worth - x.worth)[0];
        if (blow) return blow.act;
        // nothing reaches from here: step beside them while a Strike can still follow
        const step = near(a.x, a.y) > 1 && K.moveOptions(s, a.id).filter((o) => near(...o.to) === 1 && a.tempo - o.tempoCost >= s.rules.actionCosts.strike).sort((x, y) => x.tempoCost - y.tempoCost)
          .map((o) => ({ type: "move", actor: a.id, to: o.to })).find((m) => { const st = after(s, m); return st && !st.actors[a.id].defeated; });
        return step || act;
      }
      if (!R.awayRounds.includes(s.round)) return act;
      const gap = (x, y) => Math.min(...full.map((u) => K.dist(s, x, y, u.x, u.y))), clear = (x, y) => gap(x, y) > R.reach;
      const cost = H.guardAp(s, a), guard = { type: "guard", actor: a.id };
      // the farthest tile out of reach that still leaves `keep` points; the cheapest of equals
      const ways = (st, keep) => { const me = st.actors[a.id];
        return K.moveOptions(st, a.id).filter((o) => clear(...o.to) && me.tempo - o.tempoCost >= keep).sort((x, y) => gap(...y.to) - gap(...x.to) || x.tempoCost - y.tempoCost)
          .find((o) => { const next = after(st, { type: "move", actor: a.id, to: o.to }); return next && !next.actors[a.id].defeated; }); };
      // ready: from this state the turn can still end out of reach, with `keep` points left for the Guard
      const ready = (st, keep) => { const me = st?.actors[a.id]; if (!me || me.defeated) return false;
        const need = me.guardUsedThisTurn ? 0 : keep;
        if (clear(me.x, me.y)) return me.tempo >= need;
        return st.phase === "action" && st.order[st.turnIndex] === a.id && me.tempo > 0 && !!ways(st, need); };
      const here = clear(a.x, a.y), keep = ready(s, cost) ? cost : 0;
      if (!ready(s, keep)) return act;   // no way out: play on
      const canGuard = !a.guardUsedThisTurn && a.tempo >= cost && !!after(s, guard), done = act.type === "end" || act.type === "stall";
      const back = () => { const o = ways(s, a.guardUsedThisTurn ? 0 : keep); return o && (!here || gap(...o.to) > gap(a.x, a.y)) ? { type: "move", actor: a.id, to: o.to } : null; };   // out, and then as far as the points go
      if (done) return back() || (canGuard ? guard : act);
      const next = after(s, act); if (!next) return act;
      const me = next.actors[a.id], goesIn = here && me && !clear(me.x, me.y);
      const wasIn = () => { for (let i = s.log.length - 1; i >= 0; i--) { const e = s.log[i]; if (e.actor !== a.id) continue; if (e.kind === "turn") return false; if (e.kind === "move" && (e.path || []).some(([x, y]) => !clear(x, y))) return true; } return false; };
      if (ready(next, keep) && !(goesIn && wasIn())) return act;   // they still get out: strike first
      return back() || (canGuard ? guard : { type: a.tempo > 0 ? "stall" : "end", actor: a.id });
    }
    // Hit squad HS1b: a completed squad chant takes the lead off the field. No ship, no P2
    // chain (s.abduction stays unset, the escape-ship guards keep today's rules); the Grey fights on.
    function hitSquadTake(s, victim, grey) {
      victim.defeated = true; victim.escaped = true; victim.noXp = true; victim.tempo = 0;
      H.pactLeave?.(s, victim);   // a fall ends a live pact call (defeat-sites; no-ops without one)
      victim.leaveReason = "taken by the squad's chant";
      log(s, { kind: "ritual", actor: grey.id, target: victim.id, tiles: [[victim.x, victim.y]], text: `${victim.name} is taken: the chant closes and ${victim.name} is gone from the fight.`, why: ["The retrieval completed. Damage can break the chant before it ends."] });
    }
    return { Factions, hitSquadAdvise, hitSquadTape, hitSquadTake, stanceFor, hostileSidesFor, scenarioCivilians, scenarioPickup, cartoonFoe, hitSquadFoe, seatFromRoster, hitSquadRoster: HitSquad ? HitSquad.ROSTER : null, squadFieldable: HitSquad ? HitSquad.squadFieldable : null, callUpSubstitute: HitSquad ? HitSquad.callUpSubstitute : null };
  })();
});
