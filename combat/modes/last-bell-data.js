"use strict";
// The Last Bell (codex-last-bell-spec, LB1): a duel over three bells, one lit at a time. The rule is the `bells` objective (modes/objectives.js);
// this is its ground, its numbers and where the two stand. The Scenarios row that opens it is LB2.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatLastBell = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const arena = { name: "The Last Bell", map: Array(9).fill("........."), objects: [] };   // flat, dry and open
  const objective = { kind: "bells", tiles: [[4, 5], [6, 2], [2, 2]], toWin: 2, deadline: 6 };   // lit in this order
  const starts = { player: [2, 6], rival: [6, 6] };
  const opens = "rival";   // whose turn is first, so the player sees where they commit
  return { arena, objective, starts, opens };
});
