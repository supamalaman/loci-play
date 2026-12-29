"use strict";
// Skill trees (claude-skill-trees-spec; Mala, R-20261205-102): the four general trees, as data. The rules are in skill-trees.js.
// A general tree's skills are the perk menu's own lines (account.js rules.perkMenu): the name, words, price and ranks are read from there, so
// they are written once. What is here is where each line stands: its tree and its tier, in the order it is drawn.
// `deeds` are what pays the tree besides XP the account already earns (account.js noteDeed, noteDeeds); `track` says the same to the player.
// A tree may set its own `tiers`. A skill of a tree's own (`skills`, none yet) is { id, name, shape: "hub"|"skill", kind: "active"|"passive",
// tier, at: [col, row], requires: { skills, level, deed: { id, n } }, cost, cap, effect, text }; one with no `effect` is not built, and is left out.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSkillTreesData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const rules = {
    xpPerLevel: 100,                                    // as the account's own level; one point a level (provisional, spec Decisions 2)
    tiers: { novice: 1, adept: 10, expert: 20 },        // the tree level each tier opens at (provisional, spec Decisions 1)
    deedXp: 20,                                         // what one deed pays its tree (provisional, spec Decisions 2); a foe's second time is half a deed
    deedCap: 5,                                         // how many of one deed a single battle can pay for, so ten MENDs in a fight are not two levels
    homeless: "field",                                  // where a perk nobody has placed yet is found, so that none is ever missing
  };
  const trees = {
    combat: { name: "Combat", kind: "general", track: "Combat XP from real battles", perks: {
      novice: ["vitality", "vigor", "goodLoser", "quickHands", "extendedMagazine", "cornerWork", "longArm", "longBreath", "movingTarget"],
      adept: ["rootedStance", "riposte"], expert: [] } },
    mind: { name: "Mind", kind: "general", track: "Learning XP, and each foe you study or trait you take on outside boss fights", deeds: ["studied", "imitated"], perks: {
      novice: ["focus", "quickStudy", "musedUpon", "hardToRead"], adept: ["dryShod"], expert: ["soulChoir"] } },
    presence: { name: "Presence", kind: "general", track: "Foes talked down or sealed outside boss fights, good busks and Hall hires", deeds: ["persuaded", "sealed", "busks", "hires"], perks: {
      novice: ["warmReception", "nameRecognition", "bargainHall", "crowdWork", "cheerfulGiver", "cleanBooks", "curator"],
      adept: ["familiarFaces", "mercyLedger", "bindersContract", "surgeonsRapport", "patientCapital"], expert: ["cycleBreaker"] } },
    field: { name: "Field", kind: "general", track: "Mending, salvage, cooking, communing, and wins in rain, clear sun, heat or at night, all outside boss fights; and Board jobs", deeds: ["mended", "salvaged", "cooked", "communed", "storm", "sun", "nightWins", "boardJobs"], perks: {
      novice: ["groundskeeper", "packrat", "handholds", "goodCompany", "weatherwise", "sunDiscipline", "fieldMedicsHabit", "hearthCook", "salvagersEye", "secondShovelful", "mantleRack", "earlyMantle"],
      adept: ["kilnHands", "huntersLicense", "nightShift", "keeperOfHeirlooms", "wardOfTheWild", "nurseryHand", "mossbond", "breakwaterMason", "floeBreaker", "seaLegs"],
      expert: ["widenedPalace", "paragonsSeat"] } },
  };
  // Lines that hand something over the moment they are bought: a respec leaves them, or buying them again would hand it over again.
  const kept = { groundskeeper: "its chits are already yours" };
  // A line sold at another price before (ISO time it changed): a respec gives back what was paid.
  const repriced = { soulChoir: { until: "2026-11-01T06:01:25Z", cost: 1 } };   // 50 since 1.3.498
  return { rules, trees, kept, repriced };
});
