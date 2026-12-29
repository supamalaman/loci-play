"use strict";
// The lore page's entries (gemini-thinning-lore-spec TL1; R-20261228-82, -88). Every word here was picked by Mala on the vault page
// Desk, Lines to Pick: change none without asking. No entry says what caused the Thinning (R-20261213-101).
//   free: everybody has it from the start. on: what has to happen first; lore/lore.js unlocks by it. mastery is the first concept you
//   master, myth the first myth or archetype you fight, cutscene the end of a story cutscene, parley the first time you come to terms.
//   HINT is what Arantxa says when the first story scene or film ends (R-20261228-93); cutscene_thinning_hint quotes it, so "cutscene" is raised only by her saying it.
//   MYTH_CREWS: whose fighters count as a myth or archetype.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatLoreData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const HINT = "The walls are wearing thin, and no one here can name why.", MYTH_CREWS = ["divinity", "spirit", "lanka", "ayodhya"];
  const ENTRIES = [
    { id: "baseline_thinning", title: "After the Thinning", free: true, text: "Since the Thinning, the walls between thought and matter have worn thin. Everyone has seen it on the news: mastering a concept gives real power, archetypes step out of stories, and old myths walk the street. Official bulletins call it 'an atmospheric resonance event' and advise staying calm." },
    { id: "baseline_theories", title: "Street Speculation", free: true, text: "Nobody agrees on how long the Thinning will hold. Some say the Anti-Dream Department knows more than it prints; others say the concepts themselves are pressing in from somewhere else. Neither the government nor the old archives have given an answer." },
    { id: "concept_mastery", title: "First Concept Mastered", on: "mastery", text: "Holding a concept until it answers back feels less like learning a skill and more like tuning into something already waiting on the other side of the wall." },
    { id: "myth_met", title: "Living Myths", on: "myth", text: "The myths that walk the city aren't wearing costumes. Whatever lowered the barriers let old stories step through whole—and they remember every word told about them." },
    { id: "cutscene_thinning_hint", title: "What the Cutscenes Show", on: "cutscene", text: `Record of what was spoken: '${HINT}'` },
    { id: "parley_rumor", title: "Voices in Parley", on: "parley", text: "Talk to enough people and you hear the same rumor: the Department studies the cracks while pretending to seal them." },
  ];
  return { ENTRIES, HINT, MYTH_CREWS };
});
