"use strict";
// The civilian is the story identity. The mantle still supplies the class and the battle rules.
// R-20261225-94, -95: one name pool for everyone. An alternate portrait is still the same person.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMantle = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PEOPLE = [
    { id: "civilian-1", art: "civilian-1", look: "Grey beard, faded aloha shirt" },
    { id: "civilian-2", art: "civilian-2", look: "Hoodie and headphones" },
    { id: "civilian-3", art: "civilian-3", look: "Nurse’s scrubs and field jacket" },
    { id: "civilian-4", art: "civilian-4", look: "Long braid and café apron" },
    { id: "civilian-5", art: "civilian-5", alternate: "civilian-5b", look: "Lilac hair, round glasses" },
    { id: "civilian-6", art: "civilian-6", look: "Moustache, blue hoodie and bat" },
  ];
  // Shared with the cartridge (R-20261225-78).
  const STARTERS = ["paladin", "warden", "thief", "kickboxer", "director"];
  const person = (id) => PEOPLE.find((p) => p.id === id) || null;
  function artFor(id, choice) {
    const p = person(id);
    return p && choice && choice === p.alternate ? p.alternate : p?.art || null;
  }
  const NAME_LIMIT = 24;
  function cleanName(raw) {
    if (typeof raw !== "string") return "";
    const name = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
    return Array.from(name).length <= NAME_LIMIT && /[\p{L}\p{N}]/u.test(name)
      && /^[\p{L}\p{M}\p{N} .·&'’‐‑-]+$/u.test(name) ? name : "";
  }
  // Receive the same Tracery runtime used for dialogue. It loads after this module in the app.
  function rollName(tracery, grammar, previous = "", seed = Math.random()) {
    const deck = tracery.fromObjects({ events: { name: grammar.origin } }, grammar);
    for (let i = 0; i < 12; i++) {
      const pick = deck.say("name", { seed: `${seed}:${i}` });
      const name = !pick.fallback && cleanName(pick.text);
      if (name && name !== previous) return name;
    }
    return "";
  }
  const takesUp = (who, className, name) => `${cleanName(name) || who?.name || "A civilian"} takes up the ${String(className).replace(/^The |,.*$/g, "")} mantle`;
  return { PEOPLE, STARTERS, NAME_LIMIT, person, artFor, cleanName, rollName, takesUp };
});
