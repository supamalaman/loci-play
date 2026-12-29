"use strict";
// Scenario objectives (random scenarios, slice 3; SCENARIOS.md section 3.2; Mala, 2026-10-30: "the random battles could use more scenarios").
// Pure functions: `outcome(setup, snap, rules)` is called by modes.js for the `scenario` mode, after the generic preface (the player's side gone is
// the enemy's win, decided there), and `text(setup, snap, rules)` is the HUD chip. The scenario rides in `rules.scenario.objective`
// ({ kind, deadline, onDeadline, ...params }); `setup.zone` is the hold zone, laid once at setup from the arena.
//
// THE CLOCK (termination, docs/termination-audit.md): every objective has a deadline of at most 14 rounds (below maxRounds 40). When
// `snap.round > deadline` the battle ends with `onDeadline` ("win" or "lose"), so a side that never understands the objective still ends the fight.
//
//   survive   win at the clock; early when `clear` is set and no enemy-side unit and no rift-spawned dream monster stands; with `hero` set, lose the moment the hero is down.
//             With `machine` (a character id, Built for Giants), the clock is a win once no such fighter stands; the win says so if its pilot was lifted out
//             With `molt` ({ tandem, form }, Tandem T5a, the Answer Trial): win the moment the player's summon `molt.tandem` stands in
//             that form; lose when it falls or leaves the field, when no foe is left before it, or at the clock
//   hold      win at the clock if a player unit stands in the zone and no enemy does; or at any time when no enemy stands; lose at the clock
//             when the zone is not held ("pushed off": a loss at the clock, nobody has to be dead; the outcome carries no nonLethal flag)
//   ward      win when the ward has escaped, or is alive at the clock, or no enemy stands (unless endOnClear is false, CC1: the trip outlasts the field); lose if the ward falls without escaping, or any named civilian falls (slice 5)
//   break     win when the named object's hp is gone, or no enemy stands; lose at the clock (slice 4, SC16)
//   salvage   win when player-side carriers have gained n items this battle (event-counted pickups in mirror.salvagePicked, n = min(3, 2 × carriers)), or no enemy stands; lose at the clock (slice 4, SC17)
//   bounty    win when the marked foe is defeated, or no enemy stands; lose if the mark escaped alive, or at the clock (slice 7, SC18)
//   exit      win when the hero reaches the exit, or no enemy stands; lose at the clock (slice 7, SC19)
//   bells     two named duelists, one lit tile at a time (`tiles`, in order): whoever stands on it when the round ends scores (`roundEnd`, below) and the next lights.
//             Win at `toWin` bells, or with the rival down; at the end of round `deadline` the leader wins, and level is a draw (The Last Bell, LB1)
//   pursuit   one battle in `steps`, one squad each: win when the last step's squad is down, and stay open between two steps. The hero on the marked exit ends it
//             parted, with a warrant. Each step has its own `clock`, kept with the rest of the state on setup.pursuit by law/dispatch.js pursuitRound: when it runs
//             out the arrest trial opens, or, with the battle's one trial already used, `spent` is set and it is a loss (police pursuit, PP1)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatObjectives = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = ["survive", "hold", "ward", "break", "salvage", "bounty", "exit", "bells", "pursuit"];
  const MAX_DEADLINE = 14;
  const alive = (u) => u && !u.defeated && (u.lf == null || u.lf > 0);
  const objectiveOf = (rules) => rules?.scenario?.objective || null;
  const inZone = (zone, u) => (zone || []).some(([x, y]) => x >= u.x && x < u.x + (u.size?.w || 1) && y >= u.y && y < u.y + (u.size?.h || 1));   // any tile under a big body counts
  const enemyStanding = (snap) => snap.units.some((u) => u.side === "enemy" && alive(u) && !u.notArrived && !u.persuaded && !u.status?.sealedBeast);   // sealed: out of the fight, as in modes.js
  const riftStanding = (snap) => snap.units.some((u) => u.dream?.source === "randomEvent" && alive(u) && u.side !== "player");
  const wardOf = (snap, o) => (o.wardId ? snap.units.find((u) => u.id === o.wardId) : null);
  const namedCivilians = (snap, o) => (o.civilians || []).map((id) => snap.units.find((u) => u.id === id)).filter(Boolean);
  const playerStanding = (snap) => snap.units.filter((u) => u.side === "player" && alive(u));
  // Salvage n counts only carriers (inventoryCapacity > 0): summons, plants and 0-slot hires do not raise the need.
  const carriers = (snap) => playerStanding(snap).filter((u) => (u.inventoryCapacity || 0) > 0);
  const objectOf = (snap, o) => (snap.arena?.objects || []).find((q) => q.id === (o.objectId || "scenario-sluice"));
  const salvageGot = (snap) => Number(snap.mirror?.salvagePicked) || 0;   // event-counted pickups by player-side carriers (engine.js syncPickup); a packed pouch never counts, and useItem splices and carrier defeats cannot undercount it
  const salvageNeed = (snap) => Math.min(3, 2 * Math.max(1, carriers(snap).length || 1));
  // Every win says how it was won; the closing line reads it (dialogue/narrator.js). A new way needs a true line in every scenario of its kind: tests/scenario-win-lines.test.mjs holds the list.
  const lose = (reason) => ({ winner: "enemy", reason });
  const win = (how, reason) => ({ winner: "player", how, reason });

  // The bells' state, on setup.bells: which is lit, who has how many, the last round scored, and the two who can score.
  const bellsSetup = (enemies) => ({ lit: 0, player: 0, rival: 0, lastRound: 0, rivalId: enemies[0]?.id || null });
  const duelists = (setup, snap) => ({ player: snap.units.find((u) => u.id === (setup.hero || "player")), rival: snap.units.find((u) => u.id === setup.bells?.rivalId) });
  // Called once a round, after the last turn and the round's own steps (engine/turns.js roundTail). Returns the claim to log, or null. With a duelist down, the fall decides.
  function roundEnd(setup, snap, rules) {
    const o = objectiveOf(rules), b = setup.bells; if (o?.kind !== "bells" || !b || b.lastRound >= snap.round) return null;
    b.lastRound = snap.round;
    const two = duelists(setup, snap), at = o.tiles[b.lit]; if (!at || !alive(two.player) || !alive(two.rival)) return null;
    const who = ["player", "rival"].find((k) => inZone([at], two[k])); if (!who) return null;
    b[who]++; b.lit++;
    const more = b[who] < o.toWin && b.lit < o.tiles.length;
    return { actor: two[who].id, text: `${who === "player" ? "You claim" : `${two.rival.name} claims`} bell ${b.lit}.${more ? ` Bell ${b.lit + 1} is lit.` : ""}` };
  }

  function outcome(setup, snap, rules) {
    const o = objectiveOf(rules); if (!o || !KINDS.includes(o.kind)) return null;
    const deadline = Math.min(MAX_DEADLINE, Number(o.deadline) || MAX_DEADLINE), over = snap.round > deadline;
    if (o.kind === "survive") {
      if (o.hero && !alive(snap.units.find((u) => u.id === (setup.hero || "player")))) return lose("You fell before the count ran out.");   // Tandem T2c, the ordeal: the hero must be the one standing (a summon holding the field is not enough)
      if (o.snowball) {
        const hero = snap.units.find((u) => u.id === (setup.hero || "player"));
        if (over) return lose(`The investment had to pay off by round ${deadline}.`);
        if (hero?.snowball?.spent) return win("paid", "You grew the ledger and put its capital to use.");
        if (!hero?.snowball?.resolving && !enemyStanding(snap) && !riftStanding(snap)) return lose("The field emptied before the investment paid off.");
        return null;
      }
      if (o.molt) {   // Tandem T5a: the Answer Trial
        const t = snap.units.find((u) => u.summon && u.summon.key === o.molt.tandem && u.side === "player");
        if (!t || !alive(t)) return snap.round >= 1 || t ? lose("It fell before it could answer.") : null;   // before round 1 it may not stand there yet (the Trial places it at battle start)
        if (((t.summon.tandem && t.summon.tandem.currentForm) || 1) >= o.molt.form) return win("answered", `It reached Form ${o.molt.form}, and you are both standing.`);
        if (!enemyStanding(snap) && !riftStanding(snap)) return lose("No foe is left to answer: it never reached its last form.");
        if (over) return lose(`It had not reached Form ${o.molt.form} by round ${deadline}.`);
        return null;
      }
      const lifted = o.machine && snap.units.some((u) => u.side === "enemy" && u.escaped && u.leaveReason === "lifted out");
      if (o.clear && !enemyStanding(snap) && !riftStanding(snap)) return lifted ? win("gotAway", "The machine is down. Its pilot got away.") : win("cleared", "Nothing is left to wait out.");
      if (over && o.machine && !snap.units.some((u) => u.character === o.machine && alive(u))) return win("machine", `The machine was down by round ${deadline}.`);   // Built for Giants: the lesson was to break it (R-20261227-09)
      if (over) return o.onDeadline === "lose" ? lose(`Not clear by round ${deadline}.`) : win("clock", `Survived to round ${deadline}.`);
      return null;
    }
    if (o.kind === "hold") {
      const mine = snap.units.some((u) => u.side === "player" && alive(u) && inZone(setup.zone, u)), theirs = snap.units.some((u) => u.side === "enemy" && alive(u) && inZone(setup.zone, u));
      if (!enemyStanding(snap)) return win("cleared", "No one is left to take the ground.");
      if (over) return mine && !theirs ? win("held", `Held the ground to round ${deadline}.`) : lose("Pushed off the ground at the clock.");
      return null;
    }
    if (o.kind === "ward") {
      // A Tourist who reaches his exit is defeated+escaped; that is a win, not a fall.
      const ward = wardOf(snap, o), civs = namedCivilians(snap, o);
      if (civs.some((u) => u.defeated && !u.escaped)) return lose("A bystander fell.");
      if (ward && ward.escaped) return win("escaped", "The one you were watching for got out.");
      if (ward && ward.defeated && !ward.escaped) return lose(ward.leaveReason === "carried home" ? "Pip was carried home: the trip reads failed." : "The one you were watching for did not make it.");
      if (o.endOnClear !== false && !enemyStanding(snap)) return win("cleared", "No enemy fighter is left standing.");   // CC1 R-20261222-48: the trip outlasts the field clearing — it ends on the ward or the clock
      if (over) return o.onDeadline === "lose" ? lose(`Not clear by round ${deadline}.`) : win("clock", `They made it to round ${deadline}.`);
      return null;
    }
    if (o.kind === "break") {
      if (!snap.arena) return null;   // HUD callers without arena must not read a missing object as "broken"
      const obj = objectOf(snap, o), broken = !obj || (obj.hp != null && obj.hp <= 0);
      if (broken) return win("broken", "The gate gives.");
      if (!enemyStanding(snap)) return win("cleared", "No one is left to guard the gate.");
      if (over) return lose("The water takes the camp.");
      return null;
    }
    if (o.kind === "salvage") {
      const need = salvageNeed(snap), got = salvageGot(snap);
      if (got >= need) return win("gained", `You walk out with ${got} of what fell.`);
      if (!enemyStanding(snap)) return win("cleared", "No one is left to contest the scrap.");
      if (over) return lose("The scrap is gone before you got to it.");
      return null;
    }
    if (o.kind === "bounty") {
      const targetClass = o.targetClass;
      const targetUnit = snap.units.find((u) => u.side === "enemy" && (u.classId === targetClass || u.class === targetClass || u.character === targetClass || (o.targetId && u.id === o.targetId)));
      if (targetUnit?.persuaded && targetUnit.escaped) return { ...win("terms", "The marked target came to terms."), nonLethal: true };   // R-20261122-79: dealt with, not escaped
      if (targetUnit && (targetUnit.escaped || targetUnit.fled || targetUnit.leaveReason)) return lose("The marked target escaped alive.");
      if (targetUnit && targetUnit.defeated) return win("down", "Marked target defeated.");
      if (!enemyStanding(snap)) return targetUnit?.persuaded ? win("terms", "The marked target came to terms.") : win("cleared", "No enemy fighter is left standing.");
      if (targetUnit && snap.binds?.player?.mercy && (targetUnit.persuaded || (targetUnit.states?.incapacitated?.count ?? 0) >= 1)) return win("alive", "Marked target taken alive.");   // Rival Aims RA2: under a rival's mercy the mark cannot be downed, so subdued or persuaded counts (spec question 9)
      if (over) return lose(`Not defeated by round ${deadline}.`);
      return null;
    }
    if (o.kind === "exit") {
      const hero = snap.units.find((u) => u.side === "player" && (u.hero || u.id === "player"));
      const exits = setup.exits || [];
      if (hero && exits.some(([x, y]) => hero.x === x && hero.y === y)) {
        hero.escaped = true;
        hero.leaveReason = "reached the exit";
        return win("reached", "Reached the exit.");
      }
      if (!enemyStanding(snap)) return win("cleared", "No enemy is left to stop the escape.");
      if (over) return lose("The clock ran out before you reached the exit.");
      return null;
    }
    if (o.kind === "bells") {
      const b = setup.bells; if (!b) return null;
      if (!alive(duelists(setup, snap).rival)) return win("cleared", "Your rival is down.");
      if (b.player >= o.toWin) return win("bells", `You claimed ${b.player} bells.`);
      if (b.rival >= o.toWin) return lose(`Your rival claimed ${b.rival} bells.`);
      if (b.lastRound < deadline && !over) return null;
      if (b.player === b.rival) return { winner: "none", reason: `Level at ${b.player} each after round ${deadline}.` };
      return b.player > b.rival ? win("led", `You led ${b.player} to ${b.rival} after round ${deadline}.`) : lose(`Your rival led ${b.rival} to ${b.player} after round ${deadline}.`);
    }
    if (o.kind === "pursuit") {
      const p = setup.pursuit; if (p?.verdict === "acquitted") return { winner: "none", parted: true, reason: "Acquitted. The charges are dropped, and you walk away." };
      if (p?.verdict === "convicted") return { winner: "enemy", convicted: true, nonLethal: true, reason: "Guilty, and you accept it. You are led out." };   // convicted: no Seeds, like an acquittal (account/loot.js)
      if (!p || p.step < 0 || snap.court) return null;   // nobody has come yet, or the court is sitting: nothing is decided until it has
      const hero = snap.units.find((u) => u.id === (setup.hero || "player"));
      if (alive(hero) && snap.round >= p.opens && inZone(setup.exits, hero)) return { winner: "none", parted: true, fled: true, reason: "You got away. There is a warrant out for you." };
      if (p.step >= o.steps.length - 1 && !enemyStanding(snap)) return win("cleared", "Nobody is left to take you in.");
      if (p.spent) return lose(alive(hero) ? "You are surrounded, and the court won't sit again today." : "The time is up, and you are taken in.");
      return null;
    }
    return null;
  }

  function text(setup, snap, rules) {
    const o = objectiveOf(rules); if (!o) return "";
    const deadline = Math.min(MAX_DEADLINE, Number(o.deadline) || MAX_DEADLINE), left = Math.max(0, deadline - snap.round + 1);
    if (o.kind === "survive" && o.snowball) {
      const hero = snap.units.find((u) => u.id === (setup.hero || "player"));
      const goal = !hero?.activeLedgerId ? (hero?.pledgeUsed || (hero?.ledgerOriginations || 0) >= 2 ? "No ledgers left to plant" : "Plant a ledger") : hero.snowball?.grew ? "Spend capital to hit a foe or help an ally" : "Protect it until it grows";
      return `The Snowball · ${left} round${left === 1 ? "" : "s"} left · ${goal}`;
    }
    if (o.kind === "survive" && o.molt) { const t = snap.units.find((u) => u.summon && u.summon.key === o.molt.tandem && u.side === "player");   // Tandem T5a
      return `${rules.scenario.name || "Survive"}: ${left} round${left === 1 ? "" : "s"} left · Form ${(t && t.summon.tandem && t.summon.tandem.currentForm) || 1} of ${o.molt.form}`; }
    if (o.kind === "survive") return `${rules.scenario.name || "Survive"}: ${left} round${left === 1 ? "" : "s"} left${o.clear ? " (or clear the field)" : ""}`;
    if (o.kind === "hold") {
      const mine = snap.units.some((u) => u.side === "player" && alive(u) && inZone(setup.zone, u)), theirs = snap.units.some((u) => u.side === "enemy" && alive(u) && inZone(setup.zone, u));
      return `${rules.scenario.name || "Hold"}: ${left} round${left === 1 ? "" : "s"} left · ground ${mine && !theirs ? "yours" : theirs ? "contested" : "empty"}`;
    }
    if (o.kind === "ward") {
      const ward = wardOf(snap, o), civs = namedCivilians(snap, o);
      const wardBit = !o.wardId ? null : !ward ? "missing" : ward.escaped ? "escaped" : ward.defeated ? "lost" : "safe";
      const civBit = o.civilians?.length ? ` · civilians ${civs.filter((u) => !u.defeated || u.escaped).length}/${o.civilians.length}` : "";
      return `${rules.scenario.name || "Ward"}: ${left} round${left === 1 ? "" : "s"} left${wardBit ? ` · ward ${wardBit}` : ""}${civBit}`;
    }
    if (o.kind === "break") {
      if (!snap.arena) return `${rules.scenario.name || "Break"}: ${left} round${left === 1 ? "" : "s"} left`;
      const obj = objectOf(snap, o), hp = obj && obj.hp != null ? obj.hp : 0;
      return `${rules.scenario.name || "Break"}: ${left} round${left === 1 ? "" : "s"} left · gate ${!obj || hp <= 0 ? "broken" : `${hp} HP`}`;
    }
    if (o.kind === "salvage") {
      const need = salvageNeed(snap), got = salvageGot(snap);
      return `${rules.scenario.name || "Salvage"}: ${left} round${left === 1 ? "" : "s"} left · ${got}/${need} gained`;
    }
    if (o.kind === "bounty") {
      const targetClass = o.targetClass;
      const targetUnit = snap.units.find((u) => u.side === "enemy" && (u.classId === targetClass || u.class === targetClass || u.character === targetClass || (o.targetId && u.id === o.targetId)));
      const markState = !targetUnit ? "not on the field" : targetUnit.defeated ? "down" : "standing";   // not on the field: the target was on your side, so the bounty is won by clearing the field
      return `${rules.scenario.name || "Bounty"}: ${left} round${left === 1 ? "" : "s"} left · mark ${markState}`;
    }
    if (o.kind === "exit") {
      const goal = setup.exits?.[0] ? `reach (${setup.exits[0].join(",")})` : "no way out: clear the field";   // no reachable far-edge tile (modes.js farExit): only a cleared field wins
      return `${rules.scenario.name || "Escape"}: ${left} round${left === 1 ? "" : "s"} left · ${goal}`;
    }
    if (o.kind === "bells") {
      const b = setup.bells; if (!b) return "";
      return `${b.lit < o.tiles.length ? `Bell ${b.lit + 1} is lit` : "The bells are done"} · You ${b.player} · Rival ${b.rival}`;
    }
    if (o.kind === "pursuit") {
      const p = setup.pursuit; if (!p || p.step < 0) return rules.scenario.name || "";
      const turns = Math.max(0, p.since + o.steps[p.step].clock - snap.round), at = setup.exits?.[0];
      return `${rules.scenario.name || "Pursuit"}: ${turns} round${turns === 1 ? "" : "s"} left · ${at ? `way out at (${at.join(",")})${snap.round < p.opens ? `, open from round ${p.opens}` : ""}` : "no way out"}`;
    }
    return "";
  }

  return { KINDS, MAX_DEADLINE, outcome, text, salvageNeed, bellsSetup, roundEnd };
});
