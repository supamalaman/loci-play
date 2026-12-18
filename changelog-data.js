// Loci player-facing release history: the public copy, without the lines about fights this build leaves out (tools/web-build/public-changelog.mjs).
(function (root) {
  root.LociChangelog = {
  "entries": [
    {
      "version": "1.3.603",
      "date": "2026-12-18",
      "items": [
        {
          "kind": "changed",
          "text": "Gemini, the Warden and the Black Swan Warrior remember what they saw, and their cards show how they feel about you and why.",
          "shelf": "codex-crew-standing-cs5-build"
        },
        {
          "kind": "changed",
          "text": "Your standing with a crew can change who joins you in a random encounter, and the results show which standings changed.",
          "shelf": "muse-cs3-build"
        },
        {
          "kind": "new",
          "text": "The web version's front page now has Secret Warrior and Boss Rush buttons.",
          "shelf": "parbuckle-redux-fights-build"
        }
      ],
      "behindTheScenes": 4
    },
    {
      "version": "1.3.602",
      "date": "2026-12-17",
      "items": [
        {
          "kind": "fixed",
          "text": "courts with dense tile overlays reuse the cached backdrop, and foreground occlusion edges stay soft.",
          "shelf": "gemini-iso-cache-occlusion-build"
        },
        {
          "kind": "fixed",
          "text": "the Instar shows its larval sheet in the Archive instead of a broken tile.",
          "shelf": "muse-archive-sprites-build"
        },
        {
          "kind": "changed",
          "text": "the Cat-Owl unlocks by deed rather than token, and the roster and reward screens say so.",
          "shelf": "muse-cat-owl-co2-build"
        },
        {
          "kind": "new",
          "text": "cherishing shows the Warden polishing his sword with words naming the item, then leaves by itself.",
          "shelf": "muse-cherish-popup-build"
        },
        {
          "kind": "new",
          "text": "the player meets the squad the usual ways, including a member walking into a 1v1 random battle.",
          "shelf": "muse-hit-squad-hs1a-build"
        },
        {
          "kind": "new",
          "text": "a Stance tab opens under martial arts, and the First Stance scenario teaches the rest.",
          "shelf": "muse-kenjutsu-k5-build"
        },
        {
          "kind": "changed",
          "text": "the Manticore lesson's Omega Frogan fights at the teaching share, not full boss strength.",
          "shelf": "muse-manticore-lf-build"
        },
        {
          "kind": "changed",
          "text": "the Observe drawer shows one Study Palace Rooms tab instead of a row per familiar.",
          "shelf": "muse-observe-rooms-build"
        },
        {
          "kind": "fixed",
          "text": "the Ring of Law win and round-limit lines now say what the code does.",
          "shelf": "muse-ring-text-build"
        }
      ],
      "behindTheScenes": 6
    },
    {
      "version": "1.3.601",
      "date": "2026-12-16",
      "items": [
        {
          "kind": "new",
          "text": "Hard to Read perk (a weakness an enemy has marked on you adds 10% less per rank).",
          "shelf": "gemini-ai-insight-inp-build"
        },
        {
          "kind": "changed",
          "text": "gun-sprite characters start battles armed with it; a tool-slot gun overrides the drawn one.",
          "shelf": "gemini-drawn-guns-gu6-build"
        },
        {
          "kind": "changed",
          "text": "contact and field abilities play hit and burst sets; placed or self abilities pick delivery frames; fire, ice and earth show spell strips.",
          "shelf": "gemini-fx-upgrade-build"
        },
        {
          "kind": "new",
          "text": "Rooted Stance (first covered hit each round takes 1 less LF per rank) and Riposte (+2 potency answering a heavy from stance).",
          "shelf": "gemini-kenjutsu-kp-build"
        },
        {
          "kind": "fixed",
          "text": "a lone Architect's Live Draft can no longer seal a unit off every edge or leave one with no legal step.",
          "shelf": "gemini-lone-architect-exits-lx1-build"
        },
        {
          "kind": "new",
          "text": "Long Arm perk (cap 2) — Warrant reaches 1 tile farther per rank.",
          "shelf": "gemini-mjp-long-arm-build"
        },
        {
          "kind": "new",
          "text": "Dry Shod perk (standing dry under a vow on Lagoon Walkways mends +1 soul per rank).",
          "shelf": "gemini-overwater-resort-or2p-build"
        },
        {
          "kind": "new",
          "text": "Hospitality's Tea lens unlocks in the Lens menu once all three refinement legs complete.",
          "shelf": "gemini-tea-t3-build"
        },
        {
          "kind": "fixed",
          "text": "The Commune hint now shows the real price and LF. Class attacks build ultimate charge only when they land, at the normal rate.",
          "shelf": "parbuckle-log-fixes-build"
        }
      ],
      "behindTheScenes": 13
    }
  ]
};
})(typeof self !== "undefined" ? self : this);
