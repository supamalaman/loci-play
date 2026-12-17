// Loci player-facing release history: the public copy, without the lines about fights this build leaves out (tools/web-build/public-changelog.mjs).
(function (root) {
  root.LociChangelog = {
  "entries": [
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
    },
    {
      "version": "1.3.600",
      "date": "2026-12-14",
      "items": [
        {
          "kind": "fixed",
          "text": "An AI fighter with a gun can now climb or jump a ledge for a shot, not for a Strike alone.",
          "shelf": "claude-ai-climb-shot-build"
        },
        {
          "kind": "new",
          "text": "Enemies who live by information can mark a weakness they find in you, and press it one turn later.",
          "shelf": "claude-ai-insight-in1-build"
        },
        {
          "kind": "fixed",
          "text": "A bridge that falls over deep water now carries whoever was on it to the nearest bank, as it always said.",
          "shelf": "claude-engine-text-switches-build"
        },
        {
          "kind": "new",
          "text": "Good Company, a perk. When Kaipo curls up beside someone who rests, he mends 2 more LF per rank, up to 2 ranks.",
          "shelf": "claude-good-company-kap-build"
        },
        {
          "kind": "changed",
          "text": "SALVAGE pays kiln parts, not Seeds. Each fighter gets 4 MEND, TEND or SALVAGE uses a battle. Three new upgrades.",
          "shelf": "claude-interaction-perks-s3a-build"
        },
        {
          "kind": "new",
          "text": "Buy on credit at the Lab and the Hiring Hall when you are up to 150 Seeds short. New perk: Surgeon's Rapport.",
          "shelf": "claude-interaction-perks-s3b-build"
        },
        {
          "kind": "new",
          "text": "A foe you talked down may turn up later as an ally. New perk: Familiar Faces, for allies you already know.",
          "shelf": "claude-interaction-perks-s3c-build"
        },
        {
          "kind": "fixed",
          "text": "The Cat-Owl's mark now lasts until the foe's own turn, and Kobe's One More Possession really keeps him one turn longer.",
          "shelf": "claude-summon-text-build"
        },
        {
          "kind": "changed",
          "text": "A foe who comes to terms now leaves at the end of the turn. Talking the last foe round wins any mode that a fight can win.",
          "shelf": "claude-terms-leave-build"
        },
        {
          "kind": "new",
          "text": "Charity: give an ally your own Life Force or ΦF, or spread a large gift over three wounded allies you pick.",
          "shelf": "claude-the-investor-iv2-build"
        },
        {
          "kind": "new",
          "text": "The Tenant Answered, a teaching scenario where Aziza lodges at 50 Coherence and can be called as a Familiar without changing your account.",
          "shelf": "gemini-aziza-familiar-scenario-build"
        },
        {
          "kind": "new",
          "text": "Lagoon Walkways, a boardwalk arena over water. Its huts can be wrecked; end a turn beside one under a Vow to mend your soul.",
          "shelf": "gemini-overwater-resort-or1-build"
        },
        {
          "kind": "changed",
          "text": "How a crew thinks of you now shifts its members' chance to come to terms, by up to 15 points either way. The Terms row shows it.",
          "shelf": "muse-ledger-sockets-r3-build"
        },
        {
          "kind": "changed",
          "text": "You can walk past Kaipo and the Tourist when they stand in your way; you just can't stop on their tile.",
          "shelf": "parbuckle-bystanders-pass-build"
        },
        {
          "kind": "fixed",
          "text": "At the Chef's Table, each guest now decides by their own health and power, not the Chef's.",
          "shelf": "parbuckle-chef-table-guest-build"
        },
        {
          "kind": "new",
          "text": "An enemy Chef can now seat you at his table. Accept the meal and you both recover, or reject it and fight him there.",
          "shelf": "parbuckle-chef-w5-build"
        },
        {
          "kind": "new",
          "text": "An Architect with an Engineer on their side builds walls you can break, and they may not wall you in.",
          "shelf": "parbuckle-drafted-walls-build"
        },
        {
          "kind": "fixed",
          "text": "An item you carried into battle and did not use now always comes back, even when your stash is full.",
          "shelf": "parbuckle-full-stash-return-build"
        },
        {
          "kind": "new",
          "text": "Fifteen herbalist items turn up as loot and in the shop; eleven of them go in the cooking pot.",
          "shelf": "parbuckle-herbalist-items-build"
        },
        {
          "kind": "art",
          "text": "When Surpanakha flees, Maricha now comes as a real golden deer. There are two looks, and each battle brings one of them.",
          "shelf": "parbuckle-maricha-deer-build"
        },
        {
          "kind": "new",
          "text": "If an enemy Orgonite Trooper sees you open a dream and can't drop a tower, it can fire its Lance at you instead.",
          "shelf": "parbuckle-orgonite-s2-build"
        },
        {
          "kind": "new",
          "text": "The Raven sometimes arrives flying instead of walking.",
          "shelf": "parbuckle-raven-r5-build"
        },
        {
          "kind": "fixed",
          "text": "The web version's What's New no longer mentions a fight the web version doesn't have.",
          "shelf": "parbuckle-whats-new-public-build"
        }
      ],
      "behindTheScenes": 15
    }
  ]
};
})(typeof self !== "undefined" ? self : this);
