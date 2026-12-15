// Loci player-facing release history: the public copy, without the lines about fights this build leaves out (tools/web-build/public-changelog.mjs).
(function (root) {
  root.LociChangelog = {
  "entries": [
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
    },
    {
      "version": "1.3.599",
      "date": "2026-12-14",
      "items": [
        {
          "kind": "changed",
          "text": "Aimed hits injure a unit once a round at most. A general clear that finds no debuff to remove now eases an injury instead.",
          "shelf": "claude-aimed-wounds-as1-build"
        },
        {
          "kind": "changed",
          "text": "the Bard has his own dodge, hit, casting and ultimate poses, and a face when he talks.",
          "shelf": "claude-bard-wiring-build"
        },
        {
          "kind": "new",
          "text": "A new perk, Handholds, makes climbing a ledge cost 5 less action points per rank.",
          "shelf": "claude-handholds-cjp-build"
        },
        {
          "kind": "new",
          "text": "Kaipo is here. He opens many battles beside you, but waits out boss rushes, ship fights and trials. Rest near him and he curls up with you.",
          "shelf": "claude-kaipo-ka1-build"
        },
        {
          "kind": "changed",
          "text": "the Kraken is now as big as the kaiju. It fills four tiles of water, can be hit on any of them, and will not fit in a small pond.",
          "shelf": "claude-kraken-size-build"
        },
        {
          "kind": "fixed",
          "text": "a battle could stop with an error when a wild creature hit an MMA Fighter with Hometown Decision up.",
          "shelf": "claude-mma-wild-answer-build"
        },
        {
          "kind": "art",
          "text": "the Arctic Guardian, the Dark Elf Warrior and the Snail Knight now lean away from a blow instead of into it.",
          "shelf": "claude-recoil-live-fix-cut"
        },
        {
          "kind": "new",
          "text": "The land can raise a Cryptobiosphere when a fight scars the ground. Stop wounding it and the creature settles.",
          "shelf": "cursor-cryptobiosphere-cb2-build"
        },
        {
          "kind": "new",
          "text": "Compound Interest: plant a ledger, guard it while it grows, then spend it for 6 plus its capital, 19 at most.",
          "shelf": "cursor-investor-iv1-build"
        },
        {
          "kind": "new",
          "text": "Feathers have a use. Carry them out of a battle, and 4 with 30 Seeds sew or mend a Feather cape at the Kiln.",
          "shelf": "parbuckle-feather-recipe-build"
        },
        {
          "kind": "new",
          "text": "Read your saved Fight Tapes any time, from the Archive in town.",
          "shelf": "parbuckle-fight-tapes-build"
        },
        {
          "kind": "new",
          "text": "The Notice Board now posts wanted heads. Beat, persuade or seal one and the Bingo Book pays, more if you take them alive.",
          "shelf": "parbuckle-interaction-perks-s2b-build"
        },
        {
          "kind": "changed",
          "text": "A Warrant now hurts: an Outlaw who attacks or uses a technique takes 3 plus its breaches, 10 at most, once a turn.",
          "shelf": "parbuckle-magistrate-mj1-build"
        },
        {
          "kind": "changed",
          "text": "Conditions on a fighter's card now show at a glance whether they harm, limit, protect, strengthen or heal.",
          "shelf": "parbuckle-status-glyphs-build"
        }
      ],
      "behindTheScenes": 4
    },
    {
      "version": "1.3.598",
      "date": "2026-12-13",
      "items": [
        {
          "kind": "changed",
          "text": "foes and allies climb and jump down ledges when that is the cheapest way to a target. The Student, afraid of falling, does not.",
          "shelf": "claude-ai-climb-jump-cj1-build"
        },
        {
          "kind": "new",
          "text": "aim a gun at the head, arms or legs, for the same extra cost as an aimed Strike.",
          "shelf": "claude-aimed-shots-build"
        },
        {
          "kind": "fixed",
          "text": "a ruin held by a guardian no longer turns up in a battle dive before you have beaten the guardian.",
          "shelf": "claude-dive-held-ruins-build"
        },
        {
          "kind": "changed",
          "text": "Foes with guns now shoot, reload when nobody is beside them, and use cover against your gun.",
          "shelf": "claude-gun-gu4-build"
        },
        {
          "kind": "fixed",
          "text": "The agent duel page no longer offers fighters who only arrive in events.",
          "shelf": "claude-live-agent-picker-build"
        },
        {
          "kind": "new",
          "text": "Story, at the top of Scenarios. Malaman's first chapter is five scenes to read, and the game keeps your place.",
          "shelf": "claude-malaman-story-st1-build"
        },
        {
          "kind": "art",
          "text": "Mitsuko has a new look, in a long dark green coat with a jade hairpin, for every battle pose and all five faces.",
          "shelf": "claude-mitsuko-cut"
        },
        {
          "kind": "art",
          "text": "the Orgonite tower has its own look, and no longer shows as a fence.",
          "shelf": "claude-orgonite-tower-cut"
        },
        {
          "kind": "changed",
          "text": "Allies now stop to study plants only if they have a trait that cares for them.",
          "shelf": "claude-plant-study-trait-build"
        },
        {
          "kind": "changed",
          "text": "characters who join a fight, transform or are summoned now usually appear at once, without the puff of smoke.",
          "shelf": "claude-sprite-loading-sl2-build"
        },
        {
          "kind": "changed",
          "text": "the Warden draws a pistol and fires when he Shoots, on the map and in the close-up.",
          "shelf": "claude-warden-shoot-pose-build"
        },
        {
          "kind": "new",
          "text": "Powder and Cover, a scenario against two soldiers with flintlocks. Use cover on the way in, then stand right beside them.",
          "shelf": "cursor-gun-gu3-build"
        },
        {
          "kind": "new",
          "text": "Seven Field Kit perks and four Lab traits. For everyone: hiding lasts 1 more turn at night, and cooking on a wet tile costs 10 more AP.",
          "shelf": "cursor-interaction-perks-s2-build"
        },
        {
          "kind": "fixed",
          "text": "Battles in the Heart Court no longer stop with an error when the ground closes on a fighter.",
          "shelf": "parbuckle-heart-court-crash-build"
        }
      ],
      "behindTheScenes": 4
    }
  ]
};
})(typeof self !== "undefined" ? self : this);
