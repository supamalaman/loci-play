// Hit squad roster v1 (muse-hit-squad-spec HS1a + HS1b): the starting five — the Tallyman,
// Leilani Mangaka, the Monkey King, the Grey and the Bard — plus the Thief on the bench
// (HS2). Versioned data: every change names the tape that caused it (R-20261213-79).
// UMD like the other modes/ data files.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatHitSquad = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // v1 founds the squad on Logs 1–10 (R-20261213-85): Mangaka's hold (Log 10), the Tallyman's
  // debt (Log 5), the Monkey King's crossing (Log 8), the Bard's crowd charm (Log 9), the Grey's
  // suspension (Log 5: her army fights on while she is gone). Order is the team order (R-20261213-91).
  const ROSTER = {
    version: 1,
    tape: "Log 10",
    members: [
      { id: "tallyman", character: "boss-tallyman", habit: "H4", answer: "debt", meeting: "walks-roads", oneIn: 6 },
      { id: "mangaka", character: "mangaka", habit: "H5", answer: "hold", meeting: "rareFoe", oneIn: 100 },
      { id: "monkey_king", character: "monkey_king", habit: "crossing", answer: "crossing", meeting: "rareFoe", oneIn: 100 },
      { id: "grey", character: "visitor_grey", habit: "suspension", answer: "suspension", meeting: "rareFoe", oneIn: 100 },
      { id: "bard", character: "bard", habit: "crowd", answer: "crowd", meeting: "rareFoe", oneIn: 100 },
    ],
    bench: [{ id: "thief", character: "thief", habit: "debt", answer: "debt", meeting: "none" }],
  };
  // Size follows the player side (R-20261213-91, numbers rule): never field more squad than the
  // player brings. HS1a fields singles only; the team fight (HS4) calls this for five.
  function squadFieldable(playerCount) {
    return Math.max(1, Math.min(5, playerCount || 1));
  }
  // Match engine.js notArrived. An event ally at the opening fights from round one.
  // An ally due later cannot call a team down on a player who starts alone.
  function onPlayerSideAtStart(p) {
    return p.side === "player" && !(Number.isInteger(p.arrivesRound) && p.arrivesRound > 1);
  }
  // The bench in play (HS2): when a departure empties a seat, the retired member leaves on
  // tape evidence and the AP calls up the sub. Pure: the live ROSTER never changes here —
  // the first evolution that persists a new version is HS3's. The called-up Thief meets on
  // the existing rareFoe channel like the other singles.
  function callUpSubstitute(roster, retiredId, tape) {
    if (!roster || !Array.isArray(roster.members) || !Array.isArray(roster.bench)) throw new Error("callUpSubstitute: a versioned roster with members and bench is required");
    if (!retiredId || !roster.members.some((m) => m.id === retiredId)) throw new Error(`callUpSubstitute: no such member on the roster (${retiredId})`);
    if (roster.bench.length < 1) throw new Error("callUpSubstitute: the bench is empty, nobody to call up");
    if (typeof tape !== "string" || tape.length < 1) throw new Error("callUpSubstitute: the retirement names its tape evidence");
    const [sub, ...rest] = roster.bench;
    return {
      ...roster,
      members: [...roster.members.filter((m) => m.id !== retiredId), { ...sub, meeting: "rareFoe", oneIn: 100 }],
      bench: rest,
      changes: [...(roster.changes || []), { retired: retiredId, calledUp: sub.id, tape }],
    };
  }
  // The team fight (HS4): one opening line for both meetings, composed from the
  // live roster so HS3's evolution renames nothing by hand. `names` are display
  // names in team order; callers read them off their own character table.
  function squadLine(roster, names) {
    if (!roster || typeof roster.version !== "number" || typeof roster.tape !== "string" || roster.tape.length < 1) throw new Error("squadLine: a versioned roster with a tape is required");
    if (!Array.isArray(names) || names.length < 1 || names.some((n) => typeof n !== "string" || n.length < 1)) throw new Error("squadLine: display names in team order are required");
    return `Squad ${roster.version}, called by ${roster.tape}: ${names.join(", ")}.`;
  }
  // Display names in team order: the character table's name, else the member id
  // with words capitalized (boss-tallyman reads as Tallyman, matching spec prose).
  function squadNames(roster, characters) {
    if (!roster || !Array.isArray(roster.members)) throw new Error("squadNames: a roster with members is required");
    return roster.members.map((m) => (characters && characters[m.character] && characters[m.character].name) || String(m.id).replace(/(^|_)([a-z])/g, (match, p, c) => (p ? " " : "") + c.toUpperCase()));
  }
  return { ROSTER, squadFieldable, callUpSubstitute, squadLine, squadNames, onPlayerSideAtStart };
});
