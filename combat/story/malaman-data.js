"use strict";
// Malaman's campaign, the part that ships (claude-malaman-story-spec ST1). The words are the approved text in that spec's
// SCENES.md (R-20261213-11), copied as it stands; tests/story-door.test.mjs holds the rules, the shelf's scene-diff holds the
// copy. Later scenes are not here: nothing in this file may name what they reveal.
//
//   scenes[]  { id, place, title, art: { src, alt }, lead?, text[], choices? }
//             lead = { from: <scene id>, options: [a, b] }: the first paragraph, picked by what was chosen in that scene
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMalamanStory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const adult = (file, alt) => ({ src: `combat/sprites/malaman-adult/${file}.png`, alt }), young = (file, alt) => ({ src: `combat/sprites/malaman-teen/${file}.png`, alt });
  return {
    id: "malaman",
    title: "Malaman",
    face: adult("portrait-neutral", ""),
    rest: "Malaman stops there for tonight.",   // the chapter's end until its mission ships (ST3)
    scenes: [
      { id: "newMan", place: "Orders", title: "The new man", art: adult("portrait-neutral", "Malaman, a scarred veteran with a metal arm"),
        text: ["You serve in Frogan Manticore's army. Today your orders are to find a sleeve big enough to fit over a mechanical hand.",
          "The veteran across the table catches you staring. \"You should've seen the first one.\"",
          "You ask him if he means the arm.",
          "\"The sleeve. D-Money made it out of a pillowcase.\""],
        choices: ["Ask who D-Money was", "Ask how he lost the arm"] },
      { id: "lastSound", place: "Earth, before the war", title: "The last sound", art: adult("portrait-sad", "Malaman looking down"),
        text: ["\"My best friend,\" Malaman says. \"He took it off.\"",
          "Before you can ask another question, he taps a rhythm on the table. Three quick knocks. A pause. Two more.",
          "\"Here. Come with me for a minute.\""] },
      { id: "fire", place: "The Thinning", title: "Fire", art: young("idle", "Young Malaman in his green cape"),
        text: ["\"Devilino is attacking my planet. My family buckles me into an escape shuttle. Somebody knocks three times on the hull. I knock twice. The engines drown out whatever comes next.",
          "A seam opens in space. My shuttle passes through the barrier into the world of Loci.",
          "I land on Earth in the middle of a power cut. A boy under a streetlamp wants to know if we have a light.\""],
        choices: ["Give him the battery", "Point to the moving wheel of his bike"] },
      { id: "dMoney", place: "Earth, first words", title: "D-Money", art: young("portrait-happy", "Young Malaman grinning"),
        lead: { from: "fire", options: ["\"That's a battery.\" He touches the contacts to his busted bike lamp. It works.",
          "\"The wheel?\" He spins it. The little generator on the fork lights his lamp."] },
        text: ["\"See? Fire.\"",
          "He asks if the light is fire too. Of course. My people are half dragons. We have one word for all energy.",
          "\"Man, where you come from, how do you tell anybody their house is on fire?\""] },
      { id: "pose", place: "Earth, first call", title: "The pose", art: young("ultimate", "Young Malaman leaping, one fist in the air"),
        text: ["A monster comes through the Thinning above the viaduct. I've watched enough footage of Earth's heroes to know how to land.",
          "I do it perfectly. The pavement gives way.",
          "From somewhere underneath me D-Money yells, \"You got a pose for getting a bus out of a hole?\""],
        choices: ["Leave the bus to him", "Ask D-Money to take the wheel"] }
    ]
  };
});
