"use strict";
// Green Fence F0 (gemini-green-fence-spec): deterministic seeded Tracery-backed grammar expander with state/tag slots.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../dialogue/tracery.js"));
  else root.ConceptCombatFenceGrammar = factory(root.EnemyDialogue);
})(typeof self !== "undefined" ? self : this, function (EnemyDialogue) {
  function say(recipe, slots = {}, seed = "fence") {
    const template = Array.isArray(recipe) ? recipe : [String(recipe || "")];
    const rules = {};
    for (const [k, v] of Object.entries(slots || {})) rules[k] = [String(v)];
    if (EnemyDialogue?.fromObjects) {
      const d = EnemyDialogue.fromObjects(
        { enemy: "fence", name: "The Fence", events: { line: template }, rules, filters: { drop: ["{img", "http"], maxLength: 600 }, fallback: { line: String(template[0] || "") } },
        rules
      );
      const out = d.say("line", { seed: String(seed) }).text;
      return out.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => (Object.hasOwn(slots, k) ? String(slots[k]) : ""));
    }
    return String(template[0] || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => (Object.hasOwn(slots, k) ? String(slots[k]) : ""));
  }

  return { say };
});
