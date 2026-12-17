// Hit squad roster v1 (muse-hit-squad-spec HS1a): the first four — the Tallyman, Leilani Mangaka,
// the Monkey King and the Bard — plus the Thief on the bench (HS2). Versioned data: every change
// names the tape that caused it (R-20261213-79). UMD like the other modes/ data files.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatHitSquad = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // v1 founds the squad on Logs 1–10 (R-20261213-85): Mangaka's hold (Log 10), the Tallyman's
  // debt (Log 5), the Monkey King's crossing (Log 8), the Bard's crowd charm (Log 9).
  const ROSTER = {
    version: 1,
    tape: "Log 10",
    members: [
      { id: "tallyman", character: "boss-tallyman", habit: "H4", answer: "debt", meeting: "walks-roads", oneIn: 6 },
      { id: "mangaka", character: "mangaka", habit: "H5", answer: "hold", meeting: "rareFoe", oneIn: 100 },
      { id: "monkey_king", character: "monkey_king", habit: "crossing", answer: "crossing", meeting: "rareFoe", oneIn: 100 },
      { id: "bard", character: "bard", habit: "crowd", answer: "crowd", meeting: "rareFoe", oneIn: 100 },
    ],
    bench: [{ id: "thief", character: "thief", habit: "debt", answer: "debt", meeting: "none" }],
  };
  // Size follows the player side (R-20261213-91, numbers rule): never field more squad than the
  // player brings. HS1a fields singles only; the team fight (HS4) calls this for five.
  function squadFieldable(playerCount) {
    return Math.max(1, Math.min(5, playerCount || 1));
  }
  return { ROSTER, squadFieldable };
});
