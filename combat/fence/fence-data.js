"use strict";
// Green Fence F0 (gemini-green-fence-spec): static schema, text constants, and shared intent table.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatFenceData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FACES = ["neutral", "happy", "angry", "sad", "surprised"];
  const SCHEMA_KEYS = ["id", "title", "concepts", "faces", "state", "moves", "rules", "facets", "endings", "mastery", "lore"];

  const FENCE_TEXT = {
    hintFaint: "Something in these walls is thinner than the rest.",
    hintFull: "You detect an entrance in the walls of reality.",
    commandLabel: "X-Cross the Green Fence",
    fall: {
      prompt: "You are falling into an abyss.",
      choices: ["Catch the ledge", "Let yourself fall", "something else..."],
    },
    noMatch: [
      "The Fence does not know that word yet.",
      "The Akashic walls hold still; that word finds no purchase here.",
    ],
    recordsPlace: "the Akashic Records",
    thresholdName: "the Green Fence",
    boonPanel: "Marginalia",
    boonLead: "what you carry back",
  };

  const SHARED_INTENTS = {
    verbs: {
      give: ["give", "offer", "hand", "present", "serve"],
      take: ["take", "grab", "pick", "keep", "hold"],
      wait: ["wait", "pause", "watch", "listen", "stay"],
      lie: ["lie", "bluff", "pretend", "feign", "deceive"],
      ask: ["ask", "question", "inquire", "press", "why"],
      refuse: ["refuse", "decline", "reject", "no", "deny"],
      laugh: ["laugh", "smile", "chuckle", "jest", "grin"],
    },
    manners: {
      plain: ["plain", "plainly", "simply", "straight", "honest"],
      boldly: ["boldly", "proudly", "openly", "loudly", "bold"],
      in_secret: ["secret", "secretly", "quietly", "hidden", "whisper"],
    },
  };

  return { FACES, SCHEMA_KEYS, FENCE_TEXT, SHARED_INTENTS };
});
