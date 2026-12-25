"use strict";
// Skill trees (claude-skill-trees-spec; Mala, R-20261205-102): the four general trees, as data. The rules are in skill-trees.js.
// A general tree's skills are the perk menu's own lines (account.js rules.perkMenu): the name, words, price and ranks are read from there, so
// they are written once. What is here is where each line stands: its tree and its tier, in the order it is drawn.
// A tree may set its own `tiers`. A skill of a tree's own (`skills`, none yet) is { id, name, shape: "hub"|"skill", kind: "active"|"passive",
// tier, at: [col, row], requires: { skills, level, deed: { id, n } }, cost, cap, effect, text }; one with no `effect` is not built, and is left out.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSkillTreesData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const rules = {
    xpPerLevel: 100,                                    // as the account's own level; one point a level (provisional, spec Decisions 2)
    tiers: { novice: 1, adept: 10, expert: 20 },        // the tree level each tier opens at (provisional, spec Decisions 1)
    growing: false,                                     // true once play pays the trees (ST3): until then the screen says nothing of their levels
    homeless: "field",                                  // where a perk nobody has placed yet is found, so that none is ever missing
  };
  const trees = {
    combat: { name: "Combat", kind: "general", track: "Combat XP from real battles", perks: {
      novice: ["vitality", "vigor", "goodLoser", "quickHands", "extendedMagazine", "cornerWork", "longArm"],
      adept: ["rootedStance", "riposte"], expert: [] } },
    mind: { name: "Mind", kind: "general", track: "Learning XP, Observe and imitation", perks: {
      novice: ["focus", "quickStudy", "musedUpon", "hardToRead"], adept: ["dryShod"], expert: ["soulChoir"] } },
    presence: { name: "Presence", kind: "general", track: "Talking foes down, sealing, busking and hiring", perks: {
      novice: ["warmReception", "nameRecognition", "bargainHall", "crowdWork", "cheerfulGiver", "cleanBooks"],
      adept: ["familiarFaces", "mercyLedger", "bindersContract", "surgeonsRapport", "patientCapital"], expert: ["cycleBreaker"] } },
    field: { name: "Field", kind: "general", track: "Mending, salvage, cooking, communing, Board jobs, and wins in weather or at night", perks: {
      novice: ["groundskeeper", "packrat", "handholds", "goodCompany", "weatherwise", "sunDiscipline", "fieldMedicsHabit", "hearthCook", "salvagersEye"],
      adept: ["kilnHands", "huntersLicense", "nightShift", "keeperOfHeirlooms", "wardOfTheWild", "nurseryHand", "mossbond", "breakwaterMason", "floeBreaker", "seaLegs"],
      expert: ["widenedPalace", "paragonsSeat"] } },
  };
  // Lines that hand something over the moment they are bought: a respec leaves them, or buying them again would hand it over again.
  const kept = { groundskeeper: "its chits are already yours" };
  // A line sold at another price before (ISO time it changed): a respec gives back what was paid.
  const repriced = { soulChoir: { until: "2026-11-01T06:01:25Z", cost: 1 } };   // 50 since 1.3.498
  return { rules, trees, kept, repriced };
});
