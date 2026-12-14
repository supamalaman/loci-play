// Loci player-facing release history. Updated by tools/changelog.mjs.
(function (root) {
  root.LociChangelog = {
  "entries": [
    {
      "version": "1.3.599",
      "date": "2026-12-14",
      "items": [
        {
          "kind": "changed",
          "text": "Aimed hits injure a unit once a round at most, and anything that clears debuffs now eases injuries too.",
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
          "text": "Kaipo is here. He opens your battles beside you. Rest near him and he curls up with you.",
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
        },
        {
          "kind": "new",
          "text": "A new Secret Warrior is waiting on the front page.",
          "shelf": "secret-warrior-landing"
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
    },
    {
      "version": "1.3.597",
      "date": "2026-12-13",
      "items": [
        {
          "kind": "fixed",
          "text": "The Big Game Hunter's hair is whole again, and the dark patch between her legs is gone.",
          "shelf": "claude-big-game-hunter-recut-cut"
        },
        {
          "kind": "changed",
          "text": "An enemy Anime Duelist now brings a full deck, up to 30 points, at any level.",
          "shelf": "claude-control-v2-cv1-build"
        },
        {
          "kind": "fixed",
          "text": "The battle dive now shows the rope and both ruins on the Below board, and hovering names each one.",
          "shelf": "claude-dive-below-marks-build"
        },
        {
          "kind": "new",
          "text": "Point at a tile with a drone tower to see whose it is and how many of their towers still stand.",
          "shelf": "claude-drone-tower-ta4-build"
        },
        {
          "kind": "new",
          "text": "Towers on the Garden, a new random battle, shows how to fight the Agent Swarm's drone towers.",
          "shelf": "claude-drone-tower-ta4t-build"
        },
        {
          "kind": "fixed",
          "text": "The Kraken's head is whole again, and the dark patches between its tentacles are gone.",
          "shelf": "claude-kraken-recut-cut"
        },
        {
          "kind": "fixed",
          "text": "The Warden's casting and dodging poses have their outline and beard back.",
          "shelf": "claude-neo-warden-recut-cut"
        },
        {
          "kind": "fixed",
          "text": "The question after the Secret Warrior fight can now be answered.",
          "shelf": "claude-results-question-build"
        },
        {
          "kind": "changed",
          "text": "Battles load the art they need instead of every character's, and a fighter whose art is still loading appears in a puff of smoke.",
          "shelf": "claude-sprite-loading-sl1-build"
        },
        {
          "kind": "fixed",
          "text": "Familiar collection text follows the Large and Largest text settings, like the rest of combat.",
          "shelf": "cursor-familiar-picker-rem-build"
        },
        {
          "kind": "changed",
          "text": "Burying a foe now raises that crew's standing and logs their respect.",
          "shelf": "cursor-ledger-r2a-build"
        },
        {
          "kind": "new",
          "text": "The Lobster burrow on the dive map is guarded. Fight for it: you surface first with your finds banked, and a win reads the site.",
          "shelf": "cursor-sunken-r5-build"
        }
      ],
      "behindTheScenes": 3
    }
  ]
};
})(typeof self !== "undefined" ? self : this);
