"use strict";
// Interact (claude-interact-spec; R-20261223-125, R-20261224-01): one row for each thing on a map that can be used. The rules are in interact.js.
//   object   the object's type in terrain/vegetation-data.js
//   name     what the command list calls it
//   does     what it gives, read before the AP is spent; {n} words are this row's own numbers
//   doesSeen the same, under somebody else's line in the log
//   handler  which function in interact.js does it
//   said     the line when the player uses it
//   seen     the same line when somebody else does; {name} is theirs
//   ap       its price, when it isn't rules.actionCosts.utility
// A person uses each row once a battle. A new use adds a row here and a handler there, and touches nothing else.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatInteractData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    REACH: [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]],   // your own tile and the four beside it
    CLIMB: 1,                                            // the most levels up or down: what a plain step can manage
    THINGS: {
      bench: { object: "bench", name: "Bench", does: "Bench: sit for a moment. {nextTurnAp} AP on your next turn.", doesSeen: "{name} gets {nextTurnAp} AP on their next turn.", handler: "rest", said: "you take a brief sit", seen: "{name} takes a brief sit.", nextTurnAp: 40 },
      // Points of a hundred: guardAdd is what the shield adds to the cut of any Guard you set, and guardMax is the most it can cut.
      weaponStand: { object: "weaponStand", name: "Weapon stand", does: "Weapon stand: +{strikeAdd} to your Strikes, and your Guard stops {guardAdd} more of every 100 damage, this battle.", doesSeen: "{name}: +{strikeAdd} to their Strikes, and their Guard stops {guardAdd} more of every 100 damage, this battle.", handler: "arm",
        said: "You grabbed a weapon  and shield from the stand", seen: "{name} grabbed a weapon and shield from the stand.", strikeAdd: 2, guardAdd: 15, guardMax: 65 },
      // you: only the fighter you play is offered it. The computer never takes an egg.
      nest: { object: "forestNest", name: "Clutch of eggs", you: true, does: "Clutch of eggs: take one home. It hatches once you have brought it safely through 3 battles.", handler: "takeEgg", said: "You take one egg and leave the rest." },
    },
    // The egg (IX3; R-20261224-01, -11, -12, -27). It never joins a fighter's item list: it holds one slot by lowering what they can carry,
    // so nothing that steals, cuts, drops, uses or sells an item can reach it. breakShare is of maximum LF, in one blow.
    EGG: { battles: 3, breakShare: 0.4, bird: "the grey bird", nameMax: 24, art: "objects/forestNest", birdArt: "objects/greyBirdFace",
      line: "An egg. Bring it safely through {n}.", more: "{n} more battles", one: "1 more battle",
      took: "The egg goes home with you. It takes one slot of your pack.", fell: "You fell, so the egg still needs {n}.", broke: "That blow broke your egg.",
      hatched: "It hatched. A small grey bird looks at you.", ask: "Your egg hatched! What will you call the bird?", tooLong: "Give the bird a name of up to {n} characters.",
      noBird: "No bird is waiting for a name.", full: "Your pack is full: take something out first." },
    // Where an ordinary random battle puts one (interact.js placeStand). near: how many tiles from you, so it is worth the walk.
    STAND: { type: "weaponStand", chance: 1 / 6, near: [2, 5] },
    // The nest: only on a map with a tree, and only while you have neither egg nor bird. After an egg broke, `lucky` until one appears.
    NEST: { type: "forestNest", chance: 1 / 12, lucky: 1 / 3, near: [2, 5], artSize: 0.55 },
    NOT_PEOPLE: ["agi", "eldritch", "kraken", "mech_jellyfish", "mutant_boar", "ornithopter", "shardback", "steam_walker", "teal_eel", "visitor_ship"],   // fighters with no use for a seat or a sword
    TEXT: {
      used: "You already did that this battle.",
      held: "You are held.",
      nothing: "There is nothing to use there.",
      notYou: "Only a person can do that.",
      rested: "Rested: {n} more AP this turn.",
      restedSeen: "{name} is rested: {n} more AP this turn.",
      full: "You were already holding all the AP you can, so the rest adds nothing.",
    },
  };
});
