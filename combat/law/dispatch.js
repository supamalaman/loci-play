"use strict";
// Dispatch cutscene (muse police-cutscene SPEC, build): the Chief sends
// the police. An incarceration sentence triggers three narrator beats —
// the Call, the Chief on the radio, the Arrival — then two named officers
// walk in at opposite edges (side civilian) hunting the sentenced unit
// with the live police kit (cuff → arrest). Once per battle; a second
// call gets a radio bark, no scene, no spawns. The Chief is a radio voice
// only (speaker key policeChief, portrait slot reserved, F11).
//   RULES                                    → tunables (officer count, kneel price)
//   names(s, H)                              → the six officer names (live NAME_POOLS)
//   beats(names, reason)                     → 3 narrator beats (Continue-gated, unskippable)
//   trigger(s, H, sentencedId, opts)         → { ok, beats } (opens s.law.dispatch)
//   arrive(s, H)                             → spawns the named pair + orders (after the beats)
//   kneel(s, H, id)                          → the sentenced kneels (mercy contact)
//   isKneeling(t) / shouldKneel(s, a)        → gentle-cuff read + AI kneel check
//   noteCuff(s, H, a, t)                     → gentle log, or heat + the crowd mutters
//   onDefeat(s, H, tgt)                      → the defeat line; never a redispatch
//   wantsTrial(s, a)                         → docket open for a kneel-claim?
//   openArrestTrial(s, H, officerId, accusedId, said) → the cuffs hold, but the court hears it (`said`: the opening line when nobody was arrested)
//   pursuitRound(s, H)                       → the police pursuit, once a round: who comes next, where the way out is, and the clock
//   canGiveUp(s, a) / giveUp(s, H, a)        → refusal or null / opens the arrest trial without an arrest
//   warrantRound(s, H)                       → LI4: the FBI, for somebody who ran: the warning, then the two agents
//   warrantHeard(s, H)                       → the court closed that warrant: they leave
//   wantedHere(s, a)                         → is anybody here to give yourself up to?
//   ranAway(s)                               → the one warrant for leaving by the marked exit
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./trial.js"), require("./roster.js"));
  else root.ConceptCombatDispatch = factory(root.ConceptCombatTrial, root.ConceptCombatRoster);
})(typeof self !== "undefined" ? self : this, function (TR, Roster) {
  const RULES = { officers: 2, kneelAp: 10, heatRough: 1 };
  const FALLBACK_SIX = ["Officer Lum", "Officer Park", "Officer Akana", "Officer Vance", "Officer Diaz", "Officer Ng"];
  function names(s, H) {
    const byClass = H?.C?.namePools?.byClass || {};
    return [...(byClass.police_officer || byClass.policeOfficer || FALLBACK_SIX)];
  }
  const surname = (n) => String(n || "").replace(/^Officer\s+/, "");
  function pickNames(s, H) {
    const d = s.law.dispatch, pool = names(s, H).filter((n) => !(d.usedNames || []).includes(n));
    const rank = (n) => H.seededChance(`${s.seed}:dispatch:pick:${n}`);
    return pool.sort((x, y) => rank(x) - rank(y)).slice(0, RULES.officers);
  }
  function beats(picked, reason, reach = picked.length) {   // reach: how many officers can get onto the board (PD-01)
    const called = picked.slice(0, Math.max(0, reach)).map(surname).join(", ");
    const arrival = reach <= 0 ? ["No car can get through.", "The radio goes quiet.", "The sentence stands without them."]
      : reach === 1 ? ["One uniform crosses the line.", "The cuffs come out.", "Nobody here is leaving unnamed."]
      : ["Two uniforms cross the line.", "The cuffs come out.", "Nobody here is leaving unnamed."];
    return [
      { id: "dispatch-call", title: "The Call", text: reason === "call"
        ? ["Someone dials the precinct.", "Somewhere a radio crackles.", "The room holds its breath."]
        : ["The verdict asks for cuffs.", "Somewhere a radio crackles.", "The room holds its breath."] },
      { id: "dispatch-chief", title: "The Chief", name: "The Chief", role: "Radio", voice: "policeChief",
        text: called ? [`${called} — that scene is yours.`, "Cuff them clean. Book them right.", "The beat goes on."]
          : ["Every road to that scene is shut.", "No unit can reach it.", "The sentence stands on its own."] },
      { id: "dispatch-arrival", title: "The Arrival",
        text: arrival },
    ];
  }
  function state(s) { return ((s.law ||= {}).dispatch ||= { done: false }); }
  function trigger(s, H, sentencedId, opts = {}) {
    const d = state(s), t = s.actors[sentencedId];
    if (d.done) {   // the police come ONCE: a second call is a bark on the radio, nothing more
      H.log(s, { kind: "dispatch", beat: "bark", text: "The radio crackles: units already on scene. No second car." });
      return { ok: false, bark: true };
    }
    if (!t || t.defeated) return { ok: false, error: "There is no one left to take in." };
    const picked = pickNames(s, H), reason = opts.reason || "verdict";
    Object.assign(d, { done: true, pending: true, arrived: false, sentenced: sentencedId, reason, by: opts.by || null,
      round: s.round, officers: [], fallen: 0, heat: 0, usedNames: [...(d.usedNames || []), ...picked],
      beats: beats(picked, reason, H.unitAt && H.tileAt && H.barrierAt ? Math.min(picked.length, Roster.openEdge(s, H).length) : picked.length) });   // the copy matches who can arrive (callers without the board helpers keep the full unit)
    const civ = (s.civilians ||= { hostileTo: [], members: [] });   // the crowd turns on the sentenced side
    if (!civ.hostileTo.includes(t.side)) civ.hostileTo.push(t.side);
    H.log(s, { kind: "dispatch", beat: "call", target: sentencedId, text: `The verdict asks for cuffs: ${t.name} is sentenced, and the call goes out.` });
    return { ok: true, beats: d.beats };
  }
  function arrive(s, H) {
    const d = state(s);
    if (!d.pending || d.arrived) return [];
    d.arrived = true; d.pending = false;
    const t = s.actors[d.sentenced], reach = t && H.C.characters.police_officer ? Math.min(RULES.officers, Roster.openEdge(s, H).length) : 0;
    if (!reach) {
      H.log(s, { kind: "dispatch", beat: "noUnit", text: "The call goes out, but no unit can reach the scene." });
      // the sentence still stands: with no officer to take them, the sentenced are led out as before the call existed
      if (t && !t.defeated && H.submitFoe) H.submitFoe(s, s.actors[d.by] || s.actors.player || t, t, "incarcerated");   // the court's caller, else the player (submitFoe reads the submitter)
      return [];
    }
    // One legal tile means one officer walks in alone; zero means the no-unit fallback above. Two stand at opposite edges:
    // the scene is surrounded, not crowded (law/roster.js places).
    const crew = d.usedNames.slice(-RULES.officers).slice(0, reach);
    if (crew.length < RULES.officers) H.log(s, { kind: "dispatch", beat: "shortUnit", text: `Only one unit can reach the scene: ${crew.map(surname).join(", ")} walks in alone.` });
    const squad = Roster.responders(d.reason, { seats: crew.length });   // one of each: the cuffs by the sentenced, the line held opposite
    const sent = Roster.send(s, H, { branch: "police", reason: d.reason, target: t.id, by: d.by || null, near: t, surround: true, seats: crew.map((name, i) => ({
      who: squad[i], id: `dispatch-${surname(name).toLowerCase()}`, name, life: 80, role: "dispatch",
      with: { dispatch: { cutscene: true, target: t.id } } })) });
    const ids = sent.map((a) => a.id);
    d.officers.push(...sent.map((a) => ({ id: a.id, name: a.name })));
    H.log(s, { kind: "dispatch", beat: "arrive", target: d.sentenced, tiles: sent.map((a) => [a.x, a.y]),
      text: `${Roster.cameFor(s, H, ids, t.id, d.reason)} The ledger writes who came.` });
    return ids;
  }
  function kneel(s, H, id) {
    const a = s.actors[id];
    if (!a || a.defeated) return "There is no one there to kneel.";
    a.status.kneeling = { round: s.round };
    H.log(s, { kind: "dispatch", actor: id, text: `${a.name} kneels: hands visible, no sudden moves.` });
    return null;
  }
  const isKneeling = (t) => !!t?.status?.kneeling;
  function shouldKneel(s, a) {
    const d = s.law?.dispatch;
    if (!d?.done || d.sentenced !== a.id || a.defeated || isKneeling(a)) return false;
    if ((a.lf ?? 0) >= (a.maxLF ?? 1) * 0.5) return false;
    return (d.officers || []).some((o) => { const u = s.actors[o.id]; return u && !u.defeated; });
  }
  function noteCuff(s, H, a, t) {
    if (isKneeling(t)) {
      H.log(s, { kind: "dispatch", actor: a.id, target: t.id, text: `${a.name} cuffs ${t.name} gently: the kneeling are taken, not taken down.` });
      return;
    }
    if (!a.dispatch?.cutscene) return;
    const d = state(s);
    d.heat = (d.heat || 0) + RULES.heatRough;
    H.log(s, { kind: "dispatch", actor: a.id, target: t.id, text: `${a.name} takes ${t.name} down hard: the crowd mutters (heat ${d.heat}).` });
  }
  function wantsTrial(s, a) {
    if (a.claimTrial || a.status?.kneeling) return false;   // the claim IS the response-kneel, never the posture
    return (!s.trial || s.trial.over) && !s.trialDone;   // docket spent (dispatch arrests come after a verdict) → no court
  }
  function openArrestTrial(s, H, officerId, accusedId, said = null) {
    const o = s.actors[officerId], t = s.actors[accusedId];
    if ((s.trial && !s.trial.over) || s.trialDone) {
      if (t) delete t.claimTrial;
      H.log(s, { kind: "trial", actor: accusedId, text: `${t?.name || "The accused"} claims trial from their knees, but the docket is spent: the cuffs hold.` });
      return { ok: false, error: "docket spent" };
    }
    if (!o || !t || t.defeated) return { ok: false, error: "no standing accused" };
    let counts = H.Courtroom.countsFor(s, accusedId);
    if (!counts.length) {
      const outlaw = t.status?.outlaw;
      const courtKey = outlaw?.by === officerId && outlaw.until >= t.ownerTurns ? outlaw.courtKey : null;
      const real = !courtKey || (s.cls?.courtBreaches || []).some((entry) => entry.by === officerId);
      counts = [{ grade: real ? "witnessed" : "unproven", severity: 1, actRound: s.round, ledgerAct: real, courtKey, label: "the arrest charge" }];
    }
    const trial = TR.openTrial({ form: "courtroom", accusedId, prosecutorId: officerId, seed: s.seed,
      units: H.Courtroom.fixtures(s), counts, vouchers: H.Courtroom.vouchersFor ? H.Courtroom.vouchersFor(s, accusedId) : [] });   // Bonds B6: an arrested player may be vouched for too
    trial.pleaOpen = true;   // M2b: the plea lives in convened and arrest trials (1.2), not the rite
    s.trial = { t: trial, invokerId: officerId, accusedId, queued: null, queuedDefense: null,
      contempt: [], over: false, foundAtOpen: H.Courtroom.foundIds(s, accusedId), arrestTrial: true };
    H.log(s, { kind: "trial", actor: accusedId, target: officerId,
      text: said ? `${said} The battle HOLDS while the court hears ${counts.length} count${counts.length === 1 ? "" : "s"}.` : `${t.name} claims trial from their knees: the battle HOLDS while the court hears ${counts.length} count${counts.length === 1 ? "s" : "s"}. The cuffs stay on.` });
    return { ok: true };
  }
  function onDefeat(s, H, tgt) {
    if (!tgt?.dispatch?.cutscene) return;
    const d = state(s);
    d.fallen = (d.fallen || 0) + 1;
    H.log(s, { kind: "dispatch", beat: "fallen", target: tgt.id, text: `${tgt.name} falls: the beat goes on without them. No second car tonight.` });
  }

  // ── The police pursuit (muse-police-pursuit-spec PP1, R-20261223-13): one battle, one squad after another, three ways out.
  // The steps are data (modes/scenarios-data.js, objective.steps); where it stands is s.modeSetup.pursuit; modes/objectives.js reads both.
  const inCourt = (s) => !!s.trial && (!s.trial.over || !!s.trial.awaitingJudgment);
  const docketOpen = (s) => !s.trial && !s.trialDone;
  const squadUp = (s) => Object.values(s.actors).filter((u) => u.side === "enemy" && !u.defeated && !u.notArrived && !u.persuaded && !u.status?.sealedBeast);   // the same reading as modes/objectives.js enemyStanding
  const heroOf = (s) => s.actors[s.modeSetup?.hero || "player"];
  const nearestOf = (squad, t) => squad.slice().sort((a, b) => Math.abs(a.x - t.x) + Math.abs(a.y - t.y) - Math.abs(b.x - t.x) - Math.abs(b.y - t.y))[0];
  function sendStep(s, H, p, step) {
    const t = heroOf(s), n = p.step + 1, start = s.arena.spawns?.enemy?.[0] || [s.arena.w - 1 - t.x, t.y];   // from their own side of the map: seated beside the player, 1 runner in 16 got away
    const used = state(s).usedNames ||= [], named = step.branch === "police" ? pickNames(s, H) : [];
    used.push(...named);
    // PP3: a lone arrival could give away the last win, and using the last free tile would bar flight.
    const together = step.branch === "antiDreamUnit";
    const exitFor = (spots, edge) => H.modeRules.pursuitExit(H.moduleArena(s.arena), [t.x, t.y], spots, step.exitAt, s.seed + n, edge);
    let way;
    const sent = Roster.send(s, H, { branch: step.branch, reason: "questioning", target: t.id, side: "enemy", near: start, together,
      canPlace: together ? (spots, edge) => { way = exitFor(spots, edge); return !!way; } : null,
      seats: step.seats.map((q, i) => ({ who: q.who, id: `pursuit-${n + 1}-${i + 1}`, name: q.name || named[i], life: q.life, role: "pursuit", sprite: q.sprite, gun: q.gun,
        with: { forceTarget: null, forceTargetUntil: 0, ...(q.kit || {}) } })) });   // they came for one person and fight whoever stands with them; and they walk in ready to answer
    if (!sent.length) { H.log(s, { kind: "dispatch", text: "The call goes out, but no unit can reach the scene." }); return; }   // the step is still owed: they try again next round, and nobody has beaten them
    if (s.round === 1) for (const a of sent) H.rollIn?.(s, a.id);   // here before anybody has acted, so they roll like everybody else; a later squad joins the end
    Object.assign(p, { step: n, since: s.round, opens: s.round + 1 });
    if (!together) way = exitFor(sent.map((a) => [a.x, a.y]), Roster.openEdge(s, H));
    s.modeSetup.exits = way ? [way] : [];
    H.log(s, { kind: "dispatch", beat: "arrive", target: t.id, tiles: sent.map((a) => [a.x, a.y]), text: Roster.cameFor(s, H, sent.map((a) => a.id), t.id, "questioning") });
    if (way) H.log(s, { kind: "objective", tiles: [way], text: "The way out is marked. Running wins nothing and leaves a warrant." });
  }
  // Falling (PP4): whatever would take the one they came for out of the fight opens the arrest trial instead, once a battle. True when they are held.
  // The hit, bleed and trap gates ask first (engine/states.js beforeDefeat), and so does a tap-out (engine/conditions.js submitFoe); pursuitSettle catches the rest.
  const HELD = { fall: "falls, and is held where they are.", tap: "taps out.", arrest: "is under arrest.", talk: "is talked down." };
  const policeCourt = (s) => !!s.trial?.arrestTrial && s.trial.accusedId === heroOf(s)?.id;
  const lastDown = (s) => { const e = (s.log || []).slice().reverse().find((l) => /^pursuit-/.test(l.target || "") && (l.kind === "defeat" || l.kind === "submitted")); return e && s.actors[e.target]; };
  function holdForCourt(s, H, t, how = "fall", officer = null) {
    const p = s.modeSetup?.pursuit;
    if (!p || p.step < 0 || p.verdict || s.outcome || !t || t.id !== heroOf(s)?.id) return false;
    const sitting = inCourt(s) && policeCourt(s), o = officer || nearestOf(squadUp(s), t) || lastDown(s);   // nobody left standing: the last of them to go down brings the charge
    if (!sitting && (!docketOpen(s) || !o)) return false;   // the one trial is spent: a fall is a fall
    if (t.defeated) {   // some path took them down without asking: they are stood back up
      t.defeated = false; t.spent = false;
      for (const k of ["knockedOut", "defeatedBy", "submitted", "leaveReason"]) delete t[k];
      s.corpses = (s.corpses || []).filter((c) => c.of !== t.id); if (s.corpseMade) delete s.corpseMade[t.id];
    }
    t.lf = Math.max(1, t.lf || 0);
    if (!sitting) p.court = openArrestTrial(s, H, o.id, t.id, `${t.name} ${HELD[how]}`).ok;
    return true;
  }
  function pursuitSettle(s, H) {   // first thing in checkOutcome
    const p = s.modeSetup?.pursuit, t = heroOf(s); if (!p || s.outcome || !t) return;
    if (t.defeated && !t.escaped && !t.sacrifice) holdForCourt(s, H, t, t.submitted ? "tap" : "fall");
    if (s.copBust?.offender === t.id && holdForCourt(s, H, t, "arrest", s.actors[t.status?.detained?.by])) delete s.copBust;
    const talked = t.standDownUntil >= s.round && !(t.truce?.until >= s.round);   // a mediator's truce binds both sides: nobody has lost the argument
    if (talked && !t.defeated && docketOpen(s) && squadUp(s).length && holdForCourt(s, H, t, "talk")) t.standDownUntil = 0;
  }
  // The police court's verdict on the one they came for ends the battle (modes/objectives.js reads p.verdict). False: any other trial, and the battle resumes.
  function pursuitVerdict(s, verdict) {
    const p = s.modeSetup?.pursuit; if (!p || !policeCourt(s)) return false;
    p.verdict = verdict; return true;
  }
  const pursuitCourt = (s) => !!s.modeSetup?.pursuit && policeCourt(s);
  function pursuitRound(s, H) {
    const p = s.modeSetup?.pursuit, steps = s.rules.scenario?.objective?.steps, t = heroOf(s);
    if (!p || s.outcome || !t) return;
    if (p.verdict) return H.checkOutcome(s);   // the court argues as a round begins, so its verdict ends the battle here
    if (inCourt(s)) { p.court = true; return; }   // the battle holds, and so does the clock
    if (p.court) { p.court = false; p.since = s.round; }   // whoever fought the judgment has a whole clock again
    const squad = squadUp(s);
    if (p.step < 0 || (!squad.length && p.step < steps.length - 1)) return sendStep(s, H, p, steps[p.step + 1]);
    if (!squad.length || s.round < p.since + steps[p.step].clock) return;
    if (!docketOpen(s) || t.defeated) { p.spent = true; return; }
    if (openArrestTrial(s, H, nearestOf(squad, t).id, t.id, `${t.name} is surrounded.`).ok) p.court = true;
  }
  // ── The FBI follows a warrant (claude-law-institution-spec LI4, R-20261223-95). s.courtPrior carries the charge; `fbi` on it says they come this battle.
  const WARRANT = { round: 3, life: 80 };
  const agentsUp = (s) => Object.values(s.actors).filter((u) => Roster.onWarrant(u) && !u.defeated && !u.notArrived);
  function warrantRound(s, H) {
    const w = s.courtPrior, t = s.actors.player;
    if (!w?.fbi || s.outcome || !t) return;
    const v = (s.law ||= {}).warrant ||= { sent: false, closed: false };
    if (s.round === 1) H.log(s, { kind: "dispatch", target: t.id, text: `The FBI has a warrant for ${t.name}.` });
    if (v.sent || v.closed || s.round < WARRANT.round || t.defeated || t.escaped || inCourt(s) || isKneeling(t)) return;   // nobody new is sent while they kneel or stand in court
    const sent = Roster.send(s, H, { branch: "fbi", reason: "warrant", target: t.id, near: t, surround: true, together: true,
      seats: Roster.idsOf("fbi").map((who) => ({ who, id: `warrant-${who}`, life: WARRANT.life, role: "warrant" })) });
    if (!sent.length) {
      if (!v.shut) H.log(s, { kind: "dispatch", text: "The FBI is waiting for room for both agents." });
      v.shut = true;
      return;   // the same visit is due on the next eligible round
    }
    v.sent = true;
    H.log(s, { kind: "dispatch", beat: "arrive", target: t.id, tiles: sent.map((a) => [a.x, a.y]), text: Roster.cameFor(s, H, sent.map((a) => a.id), t.id, "warrant") });
  }
  // Reads the newest docket the way the record will (account/record.js settle): innocent, or guilty with a sentence that was applied.
  function warrantHeard(s, H) {
    const w = s.courtPrior, d = (s.trialLedger || []).at(-1);
    if (!w?.fbi || d?.accused !== "player") return;
    const count = (d.recordCounts || []).find((c) => c.source === `prior:${w.id}`);
    const death = d.judgment === "accepted" && d.swordSentenced;   // an accepted death sentence answers for every charge, wherever the Sword fell
    if (!count || !(count.verdict === "innocent" || death || (d.judgment !== "fought" && count.sentence))) return;
    ((s.law ||= {}).warrant ||= { sent: false }).closed = true;
    const left = agentsUp(s); if (!left.length) return;
    for (const u of left) Object.assign(u, { defeated: true, escaped: true, noXp: true, leaveReason: "the warrant is closed", tempo: 0, hunting: null, forceTarget: null, forceTargetUntil: 0 });
    H.log(s, { kind: "dispatch", tiles: left.map((u) => [u.x, u.y]), text: "The warrant is closed, and the FBI leaves." });
  }
  const wantedHere = (s, a) => !!a && a.id === heroOf(s)?.id && (!!s.modeSetup?.pursuit || !!s.law?.warrant?.sent);
  const takers = (s) => (s.modeSetup?.pursuit ? squadUp(s) : agentsUp(s));
  function canGiveUp(s, a) {
    if (!s.modeSetup?.pursuit && !s.law?.warrant?.sent) return "Nobody here has come to take you in.";
    if (!a || a.id !== heroOf(s)?.id || a.defeated) return "They only want the one they came for.";
    if (inCourt(s)) return "The court is already hearing you.";
    if (!docketOpen(s)) return "The court sits once a battle, and it already has.";
    return takers(s).length ? null : "Nobody is standing here to take you in.";
  }
  function giveUp(s, H, a) {
    const no = canGiveUp(s, a); if (no) return no;
    const r = openArrestTrial(s, H, nearestOf(takers(s), a).id, a.id, `${a.name} gives themselves up.`);
    if (!r.ok) return r.error;
    if (s.modeSetup?.pursuit) s.modeSetup.pursuit.court = true;
    return null;
  }
  function ranAway(s) {
    const t = heroOf(s); if (!t || s.preview) return;
    ((s.cls ||= {}).warrants ||= []).push({ target: t.id, by: null, round: s.round, courtKey: `pursuit:${s.seed}`, fled: true });
  }
  return { WARRANT, warrantRound, warrantHeard, wantedHere, pursuitRound, holdForCourt, pursuitSettle, pursuitVerdict, pursuitCourt, canGiveUp, giveUp, ranAway, RULES, names, beats, trigger, arrive, kneel, isKneeling, shouldKneel, noteCuff, onDefeat, wantsTrial, openArrestTrial };
});
