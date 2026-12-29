"use strict";
// Random-battle scenarios, the data (spec ~/loci-orbit/ready-to-review/claude-random-scenarios-spec/specs/SCENARIOS.md, 3.1 and 4).
// A scenario is a premise plus an objective, laid over the options `E.randomEncounterOptions` returns (modes/scenarios.js).
// Slice 6 adds SC05 (a melee of two other crews: `mode`, `foes.groups`) and SC10 (the Warfare encounter: `encounter`). Slice 1 holds the two premise-only classic scenarios: SC03 The Open House and SC01 Night Shift at the Quarry; slice 2 adds the two authored-event ones, SC07 Brushfire Season and SC09 Something Comes Down. Both end
// the way every classic battle ends (the default branch of checkOutcome, rules.standoff, rules.maxRounds); neither adds a
// clock, because neither adds an objective. The clocked kinds (survive, hold, break, salvage, ward, bounty, exit) are later slices.
//
// Record fields (all optional unless noted):
//   id, name, minTier (1-3), weight (> 0)               required. minTier gates it by account wins (scenarios.js tierOf)
//   arenas: "any" | [designedArenaId, ...]              the map is rolled by the engine unless a list is given
//   phase: "day" | "night", weather: weatherId          forced; else the random roll stands
//   foes: "roll" | { crews: [crewId...], exclude: [classId...], count: [min, max] } | { fixed: [characterId...] }   "roll" keeps the foes the engine rolled, cut to `count[1]` (top-level count)
//   fixed: exact characters in order (teaching scenarios, SC22+); no draw, no tier trim. Exclusive with groups (groups wins if both).
//     With fixed: at: [[x, y]...] puts each fixed foe on its tile (when walkable and free), and holdTurns: n makes each keep its tile for its first n turns.
//   startAt: [x, y]                                     the player starts on this tile, not the map's spawn (when walkable and free; The Short Way Down)
//   force: { <checkpointId>: { type, ...fields } }      authored event at that checkpoint (random-events.js create force); wild: [{ kind: "brushfire" }]  a field form at the start
//                                                      one crew is drawn, then `count` of its classes (tier trims the count)
//   foes.lead: classId                                  one fixed foe, always drawn first and counted in `count` (the crew fills the rest)
//   foes.traits: { classId: [traitId...] }              traits granted to that class when it is drawn as a foe (Spilled Pot: Kitchen Animism); a granted trait carries its passives at spawn (R-20261115-38)
//   foes.look: { classId: { name?, sprite? } }         the drawn foe's name and sprite folder for this scenario (The Vocation: the maid's Vocational form, R-20261115-63)
//   foes.lf: { classId: n }                           that drawn foe's maximum LF in place of the shared share (LF_BY_COUNT); the others keep the share (Big Game: the giant, R-20261123-43)
//   foes.build: { classId: configId }                  that drawn foe fights in the named config of its class: no config roll, no wheelhouse swap (Out of the Shadow: her chains are the lesson)
//   foes.charge: { classId: n }                        with foes.build: that foe opens the battle with n ultimate charge (The Maze Garden: the full bar is the lesson)
//   foesOpen: true                                     the first foe acts first (The Maze Garden: the maze has to rise before the player can close in)
//   foes.tool: itemId | { classId: itemId }            Gun system GU3: that foe wears the tool item (its passives fold in at battle start, conditions.js relicPassives); a string arms every foe the scenario names or draws (not foes kept from the random roll)
//   companion: { character, lf?, at? }                one AI ally beside the player (random-ally-1), placed by the scenario; `lf` starts it below its maximum (Tandem T5a); without `lf` it starts full (Big Game); `at: [x, y]` puts it on that tile instead (Across the Field, C3t)
//   houses: "always"                                    rules.houses.chance becomes { default: 1 } for this battle
//   foes: { fixed: [], unbound: summonId, at: [[x, y]] }           a tandem's Trial (Tandem T2c): the only foe is that tandem, unbound; without `at` it arrives where a called summon would, within 2 tiles of the player; never rolled (chainOnly), begun from the Tandem wing
//   plants: [{ type, at: [x, y] }...]                   a vegetation species or object made on that tile by the game's own maker, replacing any object
//                                                      there; a tile off the map, in wall or water, or under a unit drops the scenario (no silent substitute; Šammu nikitti SN1a)
//   fields: [{ kind, owner, tiles: [[x, y]...] }]        living ground a fighter already owns when the battle opens (Soft Ground); `owner` is a participant id
//   kaipo: { lf? }                                     Kaipo is here although the duel is quiet (engine/kaipo.js); `lf` starts him tired (Welcome Home)
//   chainOnly: true                                    never drawn by the Random Encounter roll (scenarios.js candidates)
//   objective.exact: true                              the deadline is not moved by the tier; objective.hero: true (survive) loses the moment the hero is down
//   lendTenant: exileId                                 the exile lodges with the player at Guest for this battle only, borrowed: it settles nothing (Exile T0a: Aziza)
//   lendTenantCoherence: n, lendTenantFamiliar: true    optional overrides on lendTenant: set starting coherence and allow Familiar call while staying borrowed (settles nothing)
//   lend: [summonId...]                                 summons lent to the player for this battle only (Tandem T2b: the Mosaic); never an unlock
//   playAs: classId                                     the player fights as this class, in its own kit, for this battle only (The Tide Sample); nothing is written to the account
//   lendConcept: conceptId, lendPrimary: conceptId      concepts lent as the player's secondary / primary for this battle only (Prophecy S2; Chef W2); never an unlock
//   lendForm: "colossus"                                a form the player may grow in this battle only (engine/colossus.js); never an unlock
//   quiet: true                                        a quiet duel: no rolled ally, no event arrivals (participants or schedule); weather stands. Teaching duels (SC22+).
//   objective: { kind }                                 required; slice 1 has only "classic" (no deadline field)
//   text: { open, mid: { when, text }, result: { player, enemy, none } }   same beats as a theme (Arantxa narrates them); a result line may be a function of the narrator ctx (Break-Up ends on whether a floe broke); when: { round } | { houseOwned } | { firstFall } | { foeHolds: trigger | true }; `none` is the
//                                                      round-limit ending (winner "none"), which a theme has no line for
// Spec note: SCENARIOS.md 3.1-3.2 say every scenario carries a clock of at most 14, sections 4 and 12 say a premise-only classic one has
// none (it ends by the default branch, rules.standoff and maxRounds). Slice 1 follows 4 and 12: these two have no deadline.
//   mid.when: { round } | { houseOwned } | { firstFall }
//
// FAME HOOK (Mala, 2026-10-30): Fame is a real status, so a clean-hands win (SC11, a later slice) may pay Fame. A Fame spec
// is being written; nothing here awards Fame. When it lands, it reads `bonus.fame` on a scenario record (absent on every
// record today; tests/scenarios.test.mjs "no scenario pays Fame yet" pins that), at the same place the Seeds bonus lands.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../law/roster.js"));
  else root.ConceptCombatScenariosData = factory(root.ConceptCombatRoster);
})(typeof self !== "undefined" ? self : this, function (Roster) {
  const shots = (ctx) => Object.values(ctx?.state?.actors || {}).flatMap((u) => u.tourist?.photos || []);   // the closing lines of the photo scenarios: he is safe in every win, with a picture or without
  // Law enforcement is the police the engine already sends in response to harm (and the federal theme's cast), not a night crew.
  const LAW = Roster.lawIds();   // the police and FBI rows of law/roster.js, less the Detective, who stays in the draws
  const pipClosing = (ctx) => {   // CC1 rework 5 (R-20261223-07, R-20261223-08): one true closing line per win
    const trip = (ctx && ctx.state && ctx.state.pipTrip) || {};
    if (trip.timeUp) return trip.ending === "fruitful" ? "Time is up. Pip is safe, and his research is done." : "Time is up. Pip is safe, but his research is not finished.";
    if (trip.ending === "unfruitful") return "Pip came home safe, with too little to show.";
    return "Pip walks home with his notes.";
  };
  const pipLosing = (ctx) => {   // CC1 rework 6: one true line per loss (R-20261222-05: struck to 0 he is carried home alive)
    const ending = ctx?.state?.pipTrip?.ending;
    if (ending === "hurt") return "Pip was hurt and carried home.";
    if (ending === "lost") return "Pip does not make it home.";
    return "You're out of the fight, and Pip is still on the hill.";   // a fall, a surrender or a retreat: the trip has no ending of its own
  };

  const brokeFloes = (ctx) => (ctx && ctx.state && ctx.state.arena && ctx.state.arena.floeBreaks || 0) > 0;   // DI2 Break-Up: the ending says whether a floe broke, whatever the winner (Parcel EX return)
  const SCENARIOS = {
    threeLayersDown: { id: "threeLayersDown", name: "Three Layers Down", minTier: 1, weight: 1, arenas: ["warfareField"], quiet: true, site: "crashSite",
      foes: { fixed: ["scientist"] }, objective: { kind: "classic" },
      text: { open: "Something came down here long before you. Document before you disturb the ground.",
        mid: { when: { round: 3 }, text: "The ground keeps its own record. Disturb it before documenting, and context is lost." },
        result: { player: "The field falls quiet.", enemy: "The field remains contested.", none: "The field waits for another day." } } },
    smallPrint:{id:"smallPrint",name:"The Small Print",minTier:1,weight:1,arenas:"any",quiet:true,
      foes:{fixed:["auditor_goblin"],at:[[6,3]],holdTurns:0},objective:{kind:"classic"},
      text:{open:"A small goblin straightens his bow tie and opens a much larger ledger. ‘Nothing personal. Just the particulars.’ Observe him, read his posted Statute, and vary your techniques: repeated witnessed attacks give him precedent.",
        mid:{when:{round:3},text:"His Objection adds a tax and refuses push, pull, stun and seed riders. It never cancels the damage. Leave the posted delivery behind, or show him something new."},
        result:{player:"He checks the final entry, nods, and closes the satchel. ‘Quite in order. Well played.’",enemy:"The little auditor finds one last discrepancy. ‘A rematch, once the paperwork is sorted?’",none:"The watch ticks. The ledger stays open, with room for another day."}}},
    // AI inner dialogue ID1: The Wound Speaks — courageous Hot Pot Berserker presses when hurt; guarded Samurai shells up. Each holds Bicameral Mind (BM1); the general setting stays off.
    woundSpeaks: { id: "woundSpeaks", name: "The Wound Speaks", minTier: 1, weight: 1, arenas: ["warfareField"], quiet: true,
      foes: { fixed: ["hot_pot_berserker", "samurai"], at: [[4, 3], [6, 5]], traits: { hot_pot_berserker: ["bicameralMind"], samurai: ["bicameralMind"] } },
      objective: { kind: "classic" },
      text: { open: "Both foes have Bicameral Mind. Wound them and watch who presses the attack and who holds back.",
        mid: { when: { round: 3 }, text: "One presses through the cut. The other covers up. The pattern is the lesson." },
        result: { player: "You read them both. The next wound will not surprise you.", enemy: "They walked away still answering their own bodies, not yours.", none: "The dust settles. Both still stand, and both still flinch their own way." } } },
    openHouse: { id: "openHouse", name: "The Open House", minTier: 1, weight: 1,   // SC03
      arenas: "any",
      foes: { crews: ["money", "civic"], exclude: LAW, count: [2, 2] },
      houses: "always",
      objective: { kind: "classic" },
      text: {
        open: "There is a house nobody lives in and everybody has a claim on. The open house is open to bids.",
        mid: { when: { houseOwned: true }, text: "The deed changes hands. Nobody signed anything." },
        result: { player: "The bidding ends with your side still standing. The others leave with a story about the keys.", enemy: "The bidding ends without you, and the house is still anybody's.",
          none: "The bidding drags on until the light goes. The house stands empty, and every claim is still on the table." } } },

    nightShift: { id: "nightShift", name: "Night Shift at the Quarry", minTier: 1, weight: 1,   // SC01
      arenas: ["quarryLedge", "desertDunes"],
      phase: "night", weather: "fog",
      foes: { crews: ["civic"], exclude: LAW, count: [2, 3] },
      objective: { kind: "classic" },
      text: {
        open: "The night crew never clocked out. The stone is still warm and nobody will say who it belongs to.",
        mid: { when: { round: 5 }, text: "A work light swings over the ledge, and the shadows it throws swing with it." },
        result: { player: "The crew leaves the stone for the night, and the fog takes the work lights.", enemy: "The foreman logs you as a trespass and turns the lights back on.",
          none: "Neither side gives way until the fog lifts. The stone is still warm and still nobody's." } } },

    brushfireSeason: { id: "brushfireSeason", name: "Brushfire Season", minTier: 2, weight: 1,   // SC07
      arenas: ["desertDunes", "quarryLedge"],
      weather: "heat",                                                 // the starting sky; the climate may move it before round 5 (same as SC01's fog)
      foes: "roll", count: [1, 3],                                      // the rolled foes, trimmed to the spec's 1-3; tier 3's "at least 3" does not apply to rolled foes
      force: { midpoint: { type: "weather", weatherId: "windy" } },   // heat at the start, wind at round 5
      wild: [{ kind: "brushfire" }],                                   // one front on the windward edge of the fuel
      objective: { kind: "classic" },
      text: {
        open: "The grass is the color of paper and somebody has a match. It may be a foe, or it may be the weather.",
        mid: { when: { round: 5 }, text: "The wind turns. The fire does not need convincing." },
        result: { player: "The fire runs out of what it came for.", enemy: "You are the last thing standing in a black field.",
          none: "The wind drops before anyone does, and the fire has nothing left to say." } } },

    somethingComesDown: { id: "somethingComesDown", name: "Something Comes Down", minTier: 2, weight: 1,   // SC09
      arenas: "any",
      foes: "roll", count: [1, 2],
      force: { opening: { type: "visitors" } },   // the ship arrives at round 1; the visitors are their own side and never hold the battle open
      objective: { kind: "classic" },
      text: {
        open: "The ship does not say hello. It parks.",
        mid: { when: { round: 5 }, text: "Something small and gray takes an interest in one of you." },
        result: { player: "The ship leaves with nothing, which is how you know it took something.", enemy: "The ship keeps what it came for.",
          none: "The ship hangs there until the light changes, and then it is not there." } } },

    // ── Slice 3: the objective scenarios (SCENARIOS.md section 4; modes/objectives.js, the `scenario` mode and its clock) ──
    squallLine: { id: "squallLine", name: "Squall Line", minTier: 2, weight: 1,   // SC02
      arenas: ["terraceGarden", "gardenCourt"],
      weather: "squall",
      foes: "roll", count: [1, 3],
      checkpoints: [{ id: "squallTurn", round: 4, label: "The squall turns" }, { id: "squallWrack", round: 7, label: "The wrack comes down" }],   // authored rounds 1 / 4 / 7
      force: { opening: { type: "terrain", effect: "shallow-flood" }, squallTurn: { type: "weather" }, squallWrack: { type: "terrain", effect: "fallen-cover" } },
      objective: { kind: "survive", deadline: 9, onDeadline: "win" },
      hazard: { checkpoints: [{ id: "squallDriven", round: 3, label: "Driven in by the storm" }], force: { squallDriven: { type: "monsters" } } },   // tier 3: wild things driven in
      text: {
        open: "The front arrives early. The terraces start giving the rain back downhill.",
        mid: { when: { round: 5 }, text: "Water finds the low beds first. After that it finds you." },
        result: { player: "The squall moves on without having decided anything about you.", enemy: "The front keeps what it came for.",
          none: "The sky clears on nobody in particular." } } },

    dreamRiftPicnic: { id: "dreamRiftPicnic", name: "Dream Rift Picnic", minTier: 2, weight: 1,   // SC04
      arenas: ["gardenCourt"],
      phase: "night",
      foes: "roll", count: [1, 2],
      force: { opening: { type: "dream", duration: 3, monsters: 2 } },   // a rift of three waves of two; the clock removes the case of an unreachable rift monster holding the battle open
      objective: { kind: "survive", deadline: 12, onDeadline: "win", clear: true },
      hazard: { checkpoints: [{ id: "riftTwo", round: 5, label: "A second rift" }], force: { riftTwo: { type: "dream", duration: 2, monsters: 2 } } },   // tier 3: a second wave
      text: {
        open: "Someone laid out a blanket on the one patch of lawn the night keeps opening onto something else.",
        mid: { when: { round: 5 }, text: "The sandwiches are untouched. The things coming through the seam are not interested in sandwiches." },
        result: { player: "The seam closes, and the picnic is, strictly, still on.", enemy: "The blanket is the last thing anyone sees on the lawn.",
          none: "The seam closes on an empty blanket." } } },

    untilDawn: { id: "untilDawn", name: "Until Dawn", minTier: 2, weight: 1,   // SC08
      arenas: "any",
      phase: "night",
      foes: "roll", count: [1, 2],
      objective: { kind: "survive", deadline: 10, onDeadline: "win" },   // rules.time.nightLength (a test pins it): it ends when the sky changes
      hazard: { force: { midpoint: { type: "monsters" } } },   // tier 3: the dark brings things at the midpoint
      text: {
        open: "Dawn is a long way off. Nobody on this field has agreed to wait for it.",
        mid: { when: { round: 5 }, text: "Halfway through the dark, the field gets quiet in the way that means it is listening." },
        result: { player: "The sky changes color and everyone remembers they have somewhere to be.", enemy: "You do not see the morning.",
          none: "The light comes up on a field with no one left to ask." } } },

    wolfSeason: { id: "wolfSeason", name: "Wolf Season", minTier: 2, weight: 1,   // SC06
      arenas: ["banyanGrove", "banyanEdgeGlade"],
      foes: { crews: ["wilds"], exclude: LAW, count: [1, 2] },
      wild: [{ kind: "wolf", count: 2 }],   // two pariah dogs at the edge, hostile to every side, never holding the battle open
      objective: { kind: "survive", deadline: 10, onDeadline: "win" },
      hazard: { wild: [{ kind: "brushfire" }] },   // tier 3: a fire at the grove's dry edge (only where the arena has fuel)
      text: {
        open: "The wolves came down from the ridge, and they are not particular about whom they trouble.",
        mid: { when: { round: 5 }, text: "Halfway there: the light has not changed yet, and the grove is still yours to hold." },
        result: { player: "You held the grove.", enemy: "You did not hold the grove.",
          none: "The grove goes quiet, and nobody can say who it belonged to." } } },

    // Living tiles L7 (claude-bryophyte-spec): the ground fights for you. Your bog lies at both ends of the only bridge, your moss where you start.
    softGround: { id: "softGround", name: "Soft Ground", minTier: 1, weight: 1, arenas: ["bioswaleCourt"], phase: "day", quiet: true, weather: "rain",
      foes: { fixed: ["mutant_boar", "oni_yokozuna"], at: [[9, 3], [9, 2]] }, startAt: [1, 3],
      fields: [{ kind: "sphagnum", owner: "player", tiles: [[7, 2], [7, 3], [7, 4], [3, 2], [3, 3], [3, 4]] }, { kind: "cushion", owner: "player", tiles: [[1, 2], [1, 3], [1, 4]] }],
      clear: [[7, 2], [7, 3], [7, 4], [3, 2], [3, 3], [3, 4], [1, 2], [1, 3], [1, 4]], objective: { kind: "classic" },
      text: { open: "Two brawlers are coming over the bridge, and the bog at both ends of it is yours. It slows any foe who steps in it or ends a round there, never you. Your moss softens blows and falls while you stand on it. Let them come to you.",
        mid: { when: { round: 3 }, text: "Attacks wear the ground away, yours as well as theirs. Keep your own area attacks off the moss you want to keep." },
        result: { player: "The ground held, and so did you.", enemy: "They came through the bog all the same.", none: "Rain fills the footprints, and the moss says nothing." } } },

    holdTheFord: { id: "holdTheFord", name: "Hold the Ford", minTier: 1, weight: 1,   // SC15
      arenas: ["canalGarden", "bioswaleCourt"],
      weather: "rain",
      ford: {
        canalGarden: { crossing: [[6, 2], [7, 2], [8, 2]], spill: [[6, 1], [7, 1], [8, 1]], bypassRow: 8 },
        bioswaleCourt: { crossing: [[4, 3], [5, 3], [6, 3]], spill: [[4, 2], [5, 2], [6, 2]] },
      },
      foes: "roll", count: [2, 3],
      checkpoints: [{ id: "fordRise", round: 4, label: "Ford surge warning" }],
      force: { fordRise: { type: "terrain", effect: "water-surge" } },
      objective: { kind: "hold", deadline: 8, onDeadline: "lose" },
      hazard: { wild: [{ kind: "flashFlood" }], checkpoints: [{ id: "fordRise", round: 2, label: "Early ford surge warning" }] },   // tier 3: a flash flood front and an earlier rise
      text: {
        open: "Hold the three ford stones. Crossing shallow water costs movement. Watch the marked current and the surge warnings.",
        mid: { when: { round: 5 }, text: "Check the marked tiles before ending your turn. A current can sweep you off the ford." },
        result: { player: "The crossing is yours, and the water gives no opinion.", enemy: "The ford belongs to whoever crosses it last.",
          none: "The water takes the ford, and with it the argument." } } },

    // Slice 5 (SCENARIOS.md §9 row 5): ward kind + afterCreate civilians / Tourist. SC11 is classic with customers on the field;
    // SC12–SC14 run the ward clock. Clean-hands Seeds (SC11) and the Sasquatch photo bonus are paid by the scenario mint (scenarios.js, bonus check).
    marketDay: { id: "marketDay", name: "Market Day", minTier: 1, weight: 1,   // SC11
      arenas: ["terraceGarden", "loiTerraces", "canalGarden"],
      foes: { crews: ["street"], exclude: LAW, count: [2, 2] },
      civilians: [{ id: "customer-1", name: "Customer" }, { id: "customer-2", name: "Customer" }],
      objective: { kind: "classic" },
      bonus: { seeds: 8, cleanHands: true },   // paid by the scenario mint (scenarios.js); cleanHands: no "civilians are now hostile" faction log
      text: {
        open: "It is market day. The people here came for tomatoes and are not impressed by you.",
        mid: { when: { round: 4 }, text: "A customer steps behind a stall and does not step out." },
        result: { player: "The market closes around you like water.", enemy: "The stalls fold up. Somebody sweeps.",
          none: "The market packs up with nobody settled, and the tomatoes go home." } } },

    hostageHall: { id: "hostageHall", name: "Hostage Hall", minTier: 2, weight: 1,   // SC12
      arenas: ["gardenCourt", "oculusCourt"],
      foes: { crews: ["street", "masks"], exclude: LAW, count: [2, 3], aggressive: true },
      civilians: [{ id: "customer-1", name: "Customer", middle: true }, { id: "customer-2", name: "Customer", middle: true }],
      objective: { kind: "ward", deadline: 12, onDeadline: "win", civilians: ["customer-1", "customer-2"] },
      bonus: { seeds: 10 },
      text: {
        open: "Two people are standing in the middle of the hall who did not come to fight. The people who did have noticed.",
        mid: { when: { round: 6 }, text: "Someone says the quiet part loudly: nobody gets hurt if you do not move." },
        result: { player: "The hall empties out slowly, and everyone is counted twice.", enemy: "A name goes on the report, and it is a bystander's.",
          none: "The hall empties on the clock with nobody claiming it." } } },

    photoSafari: { id: "photoSafari", name: "Photo Safari", minTier: 1, weight: 1,   // SC13
      arenas: ["banyanGrove", "punchbowlRim", "canalGarden"],
      foes: "roll", count: [1, 1],
      tourist: true,
      wildPick: [[{ kind: "wolf", count: 2 }], [{ kind: "feralPig" }, { kind: "nettleCaterpillar" }]],
      objective: { kind: "ward", deadline: 10, onDeadline: "win", wardId: "tourist" },
      bonus: { seeds: 6 },
      text: {
        open: "A man with a camera has wandered into the bad part of the park. He thinks the wolves are a good composition.",
        mid: { when: { round: 5 }, text: "He photographs the wolf. The wolf is polite about it, for exactly one round." },
        result: { player: (ctx) => shots(ctx).length ? "He gets his picture, and you get his thanks." : "No picture this time. He is in one piece, and you get his thanks.", enemy: "The camera is found later, and not the man.",
          none: "The park keeps its picture, and so does he, somewhere." } } },

    sasquatchSighting: { id: "sasquatchSighting", name: "Sasquatch Sighting", minTier: 3, weight: 2,   // SC14 (R-20261126-05: bumped so the pair shows)
      arenas: ["banyanGrove"],
      foes: "roll", count: [1, 1],
      tourist: true,
      wild: [{ kind: "sasquatch", far: true }],
      objective: { kind: "ward", deadline: 12, onDeadline: "win", wardId: "tourist" },
      bonus: { seeds: 10, sasquatchPhoto: true },   // mint (S7) pays when tourist.photos names a sasquatch
      text: {
        open: "He has waited his whole life to be here. The thing in the trees has waited longer.",
        mid: { when: { round: 6 }, text: "He stops walking. So does the forest." },
        result: { player: (ctx) => shots(ctx).some((p) => p.sprite === "sasquatch") ? "The shot is taken. Nobody tells him what it cost." : "He never gets the shot he waited for, but he is in one piece.", enemy: "The forest keeps the picture, and so does he, somewhere.",
          none: "The forest keeps its quiet, and the clock runs out." } } },

    cartoonCataclysm: { id: "cartoonCataclysm", name: "The Cartoon Cataclysm", minTier: 1, weight: 1,   // CC1 (muse-cartoon-cataclysm-spec#CC1): Protect Pip
      arenas: ["terraceGarden"],
      foes: { lead: "tactical_operative", crews: ["civic"], count: [2, 2], exclude: [], traits: { tactical_operative: ["orgoniteDrilled"] }, name: "Anti-Dream Agent" },   // R-20261222-62: the mission's own foes, first pair and round-3 pair alike, are all labelled Agent
      waves: [{ round: 3, count: 2 }],   // R-20261222-48: beating the first two Agents doesn't end it — two more climb the hill in round 3
      tourist: true, pip: true, noExtraFoes: true,   // R-20261223-08: random events bring no extra foes or villains; R-20261223-36: nor visitors, who carry fighters off; weather stays
      objective: { kind: "ward", deadline: 14, onDeadline: "win", wardId: "pip", endOnClear: false },   // R-20261222-48: it ends when Pip gets home or is hurt, taken or out of time
      text: {
        open: "Pip came up the hill with a notebook. The Agents came up it with a carbine.",
        mid: { when: { round: 7 }, text: "Halfway through the trip: Pip is still writing." },
        result: { player: pipClosing, enemy: pipLosing,
          none: "The clock runs out on the hill, and the notes stay unfinished." } } },

    // The wild student's teaching scenario (claude-sasquatch-remainder-spec S3): a Sasquatch close by in a grove, watching from the
    // first round. Learning is the live genius roll (insight.js GENIUS), so the text promises only what follows if it learned.
    theStudent: { id: "theStudent", name: "The Student", minTier: 3, weight: 1,
      arenas: ["banyanGrove"],
      foes: "roll", count: [1, 1],
      wild: [{ kind: "sasquatch" }],
      objective: { kind: "classic" },
      bonus: { seeds: 8 },
      text: {
        open: "Something in the trees is watching how you fight. Whatever you show it, it may show you back.",
        mid: { when: { round: 4 }, text: "It is learning the techniques it sees. One it has learned, it may throw at whoever it is angry with, if they are in reach, at most every other round." },
        result: { player: "You leave the grove, and it goes on watching.", enemy: "The grove keeps the fight, and the Sasquatch keeps what it saw.",
          none: "The grove goes quiet, and the watcher goes back into the trees." } } },

    linerOnTheShoal: { id: "linerOnTheShoal", name: "The Liner on the Shoal", minTier: 1, weight: 1,
      arenas: ["canalGarden"], wreckLesson: true, quiet: true,
      foes: { fixed: ["student"], holdTurns: 2 },
      objective: { kind: "classic" },
      text: {
        open: "The Cruise Ship Wreck still has a soul. Study it from Observe, then stand beside any tile and Wake it from Rituals. The Archivist is with you.",
        mid: { when: { round: 3 }, text: "An awakened wreck walks on three tiles. Leave room for the whole hull." },
        result: { player: "The canal quiets around the old liner.", enemy: "The canal closes over the lesson.", none: "The liner outlasts the fight." },
      },
    },

    // The Spring That Walks (Šammu nikitti SN1a, R-20261122-38/-39; teaching scenario, Mala's 2026-11-02 rule): the mythic plant stands on the
    // canal's west bank with a stump beside it (spec site overlay: plant (5,5), stump (5,4), Ranger (13,5), Medusa (13,3), the third spawn empty).
    // Study it, answer its one question, and she walks beside you: she wards and heals, and her sap renews. Tier 3 only, so the plant stays a rare
    // sight (the 1/1000 discovery site and keeping the root are SN1c); nothing here grants an item, a root or an account record.
    sammuSpring: { id: "sammuSpring", name: "The Spring That Walks", minTier: 3, weight: 1,
      arenas: ["canalGarden"], quiet: true,
      foes: { fixed: ["ranger", "medusa"], at: [[13, 5], [13, 3]], holdTurns: 1 },
      plants: [{ type: "sammuNikitti", at: [5, 5] }, { type: "stump", at: [5, 4] }],
      objective: { kind: "classic" },
      text: {
        open: "Something like a boxthorn grows by the canal, where the old story says it should not. Study it from Observe, answer what it asks, and it may walk beside you.",
        mid: { when: { round: 3 }, text: "If she answers you, she tends the hurt first. A wounded friend near her heals more than once." },
        result: { player: "The canal runs on, and the far bank is yours.", enemy: "The water closes over the place where she grew.",
          none: "Nobody gives way. The plant by the canal keeps its secret." } } },

    // Greek Hero GH1 teaching scenario (cursor-stoicism-greek-hero-spec): meet the class as a foe. GH1 text teaches what is true now (the stances
    // announce and pay, plain damage lands, Waste Nothing shuts his purse); GH2 adds the second-channel and wait-out-the-citadel lessons.
    greekSchool: { id: "greekSchool", name: "The Patient Guard", minTier: 2, weight: 1,
      arenas: ["canalGarden"], quiet: true,
      foes: { fixed: ["greek_hero"], at: [[13, 5]], holdTurns: 1 },
      objective: { kind: "classic" },
      text: {
        open: "A man in a laurel stands his post by the canal and tells you, calmly, what he is ready to bear. Words are not armour: watch what he spends.",
        mid: { when: { round: 3 }, text: "When he sells his round for ΦF, his purse stays shut until his next turn. That is the round to press." },
        result: { player: "He yields the bank without complaint, as if he had expected it.", enemy: "He keeps his post, and says nothing about it.",
          none: "Neither of you moves him. The canal keeps its quiet." } } },

    // ── Slice 4: break and salvage (SCENARIOS.md section 9 row 4; modes/objectives.js) ──
    breakTheSluice: { id: "breakTheSluice", name: "Break the Sluice", minTier: 2, weight: 1,   // SC16
      arenas: ["canalGarden"],
      foes: "roll", count: [2, 3],
      object: { id: "scenario-sluice", type: "hatch", name: "Sluice gate", hp: 60, maxHp: 60, blocksMove: true, cover: 0.5, material: "stone", kind: "object", role: "scenario-objective" },   // drawn as hatch (verdict.js precedent); ground-targeting hits it (structures.js)
      checkpoints: [{ id: "sluice3", round: 3, label: "The water presses" }, { id: "sluice6", round: 6, label: "The banks take water" }, { id: "sluice9", round: 9, label: "The camp is wet" }],
      force: { sluice3: { type: "terrain", effect: "shallow-flood" }, sluice6: { type: "terrain", effect: "shallow-flood" }, sluice9: { type: "terrain", effect: "shallow-flood" } },
      objective: { kind: "break", deadline: 10, onDeadline: "lose", objectId: "scenario-sluice" },
      bonus: { seeds: 10 },
      text: {
        open: "Someone upstream closed the gate to starve the field of water. The field has other ideas.",
        mid: { when: { round: 5 }, text: "The gate groans. The people guarding it look up at it, and then at you." },
        result: { player: "The gate gives, and the field remembers what a river is.", ways: { cleared: "Nobody is left to hold the gate shut. Opening it can wait for morning." }, enemy: "The water arrives on a schedule that is not yours.",
          none: "The gate holds, the water waits, and nobody gets what they came for." } } },

    salvageRun: { id: "salvageRun", name: "Salvage Run", minTier: 1, weight: 1,   // SC17
      arenas: ["quarryLedge", "terraceGarden"],
      foes: "roll", count: [1, 2],
      salvage: { minPickups: 5 },   // guarantee at least n+2 contested items (n ≤ 3); placePickups in E.create still appends
      objective: { kind: "salvage", deadline: 10, onDeadline: "lose" },
      bonus: { seeds: 6 },
      text: {
        open: "A truck went over the ledge last week. Everyone is there for what fell out of it.",
        mid: { when: { round: 5 }, text: "Someone else is also counting crates." },
        result: { player: "You walk out heavy, and nobody asks what is in the bag.", ways: { cleared: "Nobody is left to fight you for the scrap." }, enemy: "The scrap is gone before you got to it.",
          none: "The scrap is still there when the round limit comes, and nobody claims it." } } },

    threeCrews: { id: "threeCrews", name: "Three Crews, One Alley", minTier: 2, weight: 1,   // SC05
      arenas: "any",
      mode: "melee",                                                   // last crew standing (modes.js melee); the crews hit each other, so the player picks the moment
      foes: { crews: "any", groups: 2, exclude: LAW, count: [2, 2] },   // two crews of two, never a feuding pair, each on a side of its own
      objective: { kind: "classic" },                                  // no deadline yet: the spec's clock of 12 ("most crew standing", D6) waits for the objective core (loop in the NOTE)
      text: {
        open: "Two crews and you, in one alley, and nobody has agreed on whose it is.",
        mid: { when: { firstFall: true }, text: "One crew is a person short. The others take that as an invitation." },
        result: { player: "The alley is yours until somebody tells it otherwise.", enemy: "You leave through the end of the alley the others left open.",
          none: "Nobody gives way, and the round limit comes. The alley is still nobody's, and all three crews know it." } } },

    // ── Slice 7: Chain-only notice-board scenarios (SCENARIOS.md section 4) ──
    bountyHunt: { id: "bountyHunt", name: "Bounty Hunt", minTier: 1, weight: 1,   // SC18
      arenas: "any",
      chainOnly: true,
      foes: "roll", count: [2, 3],
      objective: { kind: "bounty", deadline: 12, onDeadline: "lose" },
      text: {
        open: "Your name is not on this warrant. Somebody else's is, and they are in this room.",
        mid: { when: { round: 3 }, text: "The mark knows now that the warrant has their name on it." },
        result: { player: "The mark is down, and the posting takes it from there.", ways: { terms: "The mark comes to terms, and the warrant has nobody left to chase.", alive: "The mark is taken alive, and the posting takes it from there.", cleared: "Nobody is left to fight, and the posting can wait." }, enemy: "The mark is gone, and so is the posting's patience.",
          none: "The warrant expires with the mark still on their feet." } } },

    backDoor: { id: "backDoor", name: "Back Door", minTier: 1, weight: 1,   // SC19
      arenas: "any",
      chainOnly: true,
      foes: "roll", count: [2, 3],
      objective: { kind: "exit", deadline: 12, onDeadline: "lose" },
      text: {
        open: "The front door is watched. The back door is also watched, but it is farther from the people who watch it.",
        mid: { when: { round: 3 }, text: "Someone has noticed which door you are walking toward." },
        result: { player: "You are through, and the door closes behind you on a battle that is no longer yours.", ways: { cleared: "Nobody is left to watch the door. You leave by whichever one you like." }, enemy: "The door was never going to open for you.",
          none: "The back door is shut tight before you reach it." } } },

    // ── Slice 8: Polish and Hired Hands (SCENARIOS.md section 4 SC20) ──
    hiredHands: { id: "hiredHands", name: "Hired Hands", minTier: 2, weight: 1,   // SC20
      arenas: "any",
      foes: { crews: ["court", "street"], exclude: LAW, count: [3, 3] },
      gift: ["safeConduct"],
      objective: { kind: "classic" },
      text: {
        open: "You came with a letter. The people across from you have not decided whether to read it.",
        mid: { when: { round: 3 }, text: "One of them lowers a weapon, and the others look at him." },
        result: { player: "Nobody has to be carried off.", enemy: "Nobody read the letter.",
          none: "Nobody gives way, and the letter is forgotten." } } },

    // Teaching scenario for ingredient totems (Mala's 2026-11-02 rule: every major change ships one; spec claude-ingredient-totems-spec T2).
    // A Hot Pot Berserker who has learned Kitchen Animism leads a street crew: every landed blow on him spills an ingredient beside him (Spilled
    // Pot), and he wakes what spills into a totem. A cook who sees it learns it (+1 Inspiration and Kitchen Animism, kept on the account).
    // Pond Patrol (Wild Food Web W1, claude-wild-food-web-spec section 8; teaching scenario): the food web in one garden. A nettle
    // caterpillar on its host plant, a feral flock on the water beside it: the ducks go for the caterpillar before anyone else.
    pondPatrol: { id: "pondPatrol", name: "Pond Patrol", minTier: 1, weight: 1,
      arenas: ["canalGarden"],   // Canal Garden only: on Rill Garden the shore nearest a host plant can be 6 tiles off, past the ducks' reach of 4
      foes: "roll", count: [1, 2],
      wild: [{ kind: "nettleCaterpillar", near: "host", reason: "it was on the garden's leaves all along" }, { kind: "ducks", near: "water", closeTo: "nettleCaterpillar", reason: "a feral flock comes up from the water" }],
      objective: { kind: "classic" },
      text: {
        open: "A nettle caterpillar on the garden's leaves, a feral flock on the water beside it. Leave the caterpillar alone and watch what the ducks do with it.",
        mid: { when: { round: 3 }, text: "The wild has its own appetites: whatever eats is busy with its meal, and whatever is eaten runs." },
        result: { player: "The garden is yours, and so is the pond.", enemy: "You give up the garden. The ducks stay.",
          none: "Nobody gives way. The flock settles back on the water." } } },

    // Tall Grass (Wild Food Web W3, claude-wild-food-web-spec section 8; teaching scenario; tier 2, R-20261111-06): a tiger lies in the
    // grass three tiles from a feral pig. The telegraph names only "something" in the grass; the tiger springs on the pig, ×1.5 from cover.
    tallGrass: { id: "tallGrass", name: "Tall Grass", minTier: 2, weight: 2,   // R-20261126-05: bumped so the pair shows
      arenas: ["banyanGrove", "banyanEdgeGlade"],
      foes: "roll", count: [1, 2],
      wild: [{ kind: "tiger", near: "cover", reason: "it was lying in the grass all along" }, { kind: "feralPig", near: "cover", closeTo: "tiger", gap: 3, reason: "wanders in from the brush" }],
      objective: { kind: "classic" },
      text: {
        open: "Something moves in the grass, and a feral pig roots nearby. Watch the grass before you walk into it.",
        mid: { when: { round: 3 }, text: "An ambusher is strongest from cover: its first leap out of the grass hits half again as hard. In the open you can see it coming." },
        result: { player: "The field is yours. The grass goes still.", enemy: "You give up the field to whatever was waiting in it.",
          none: "Nobody gives way. Something in the grass keeps watching." } } },
    // Read the Room (AI Sight I2, claude-ai-sight-spec section 4 "I2"; teaching scenario, Mala's 2026-11-02 rule): three foes who
    // fight as one on the Canal Garden. Once you have studied them, an act their Focus decided says so in the log (one study),
    // and an act their cover decided says so too (two studies). You, and the ally the random battle rolls when it rolls one, against the three (R-20261116-07:
    // not a true three-on-three, no new allies field; event arrivals still come, as in any random battle). Tier 2, as Tall Grass: the lesson reads Observe, which a first battle teaches.
    readTheRoom: { id: "readTheRoom", name: "Read the Room", minTier: 2, weight: 1,
      arenas: ["canalGarden"],
      foes: { fixed: ["soldier", "mason", "knight"] },
      objective: { kind: "classic" },
      text: {
        open: "Three of them, and they move as one. Observe them: once you have read their side, the log tells you when their shared target is what moved one of them.",
        mid: { when: { round: 3 }, text: "While two or more of them stand, they pick a target together and cover one of their own. Study them a second time and the log also says when that cover moved one of them." },
        result: { player: "The garden is yours.", enemy: "You give up the garden.",
          none: "Nobody gives way. The garden stays contested." } } },

    meetMeThere: { id: "meetMeThere", name: "Meet Me There", minTier: 1, weight: 1,   // teaching scenario for Cooperative Principle P1: three allies, one marked tile, a short clock
      arenas: "any",
      foes: "roll", count: [1, 1],
      objective: { kind: "hold", deadline: 6, onDeadline: "lose" },
      text: {
        open: "The ground between you is three tiles wide. Hold it. The cheaper first step toward a named destination is the lesson.",
        mid: { when: { round: 3 }, text: "The foe is still walking toward the ground." },
        result: { player: "The ground is yours.", enemy: "You were pushed off the ground.",
          none: "Nobody holds the ground when the clock stops." } } },

    spilledPot: { id: "spilledPot", name: "Spilled Pot", minTier: 1, weight: 1,
      arenas: "any",
      foes: { lead: "hot_pot_berserker", crews: ["street"], exclude: LAW, count: [2, 2], traits: { hot_pot_berserker: ["kitchenAnimism"] } },   // the street crew has the Chef: a cook on their side can learn it from him too
      objective: { kind: "classic" },
      text: {
        open: "A man with a hot pot on his back and a street crew behind him, and everything in the pot is listening. Watch what he does with what spills; a cook who watches can learn it.",
        mid: { when: { round: 2 }, text: "Whatever spills from his pot is still listening, and he can wake it when his crew needs it." },
        result: { player: "The pot goes quiet. The bok choy lies down, and so does he.", enemy: "He ladles out what is left of the broth and walks off with his pot, and the ingredients follow him.",
          none: "The broth goes cold before anyone gives way. The ingredients wait in a ring around the pot." } } },

    longFront: { id: "longFront", name: "The Long Front", minTier: 3, weight: 0.5,   // SC10, selection only: the Warfare encounter, offered from the random chooser
      encounter: "warfare", mode: "warfare",
      arenas: "any",                                                   // the Warfare field (apply lays it); no map draw
      foes: "roll", count: [2, 2],                                     // the encounter's own two enemies, with its scaled events and wild animals
      objective: { kind: "classic" },
      text: {
        open: "Three sides are already on this field. They will keep going until only one side remains. None of them will stop to name the field.",   // the Warfare encounter's own opener (narrator.js BEATS.warfare), reused as SCENARIOS.md SC10 asks
        mid: { when: { round: 6 }, text: "Six rounds in. Nobody on the line is fresh any more." },
        result: { player: "Your side is the last one standing on the long front.", enemy: "The front closes over you, and the line moves on.",
          none: "The front goes quiet. Nothing has been settled and everyone knows it." } } },

    wordTravels: { id: "wordTravels", name: "Word Travels", minTier: 1, weight: 1,   // CS3 teaching: standing picks your company. The Wilds stand at 80 and the Court at 20, a Wilds ranger is at your side, a Court soldier holds its post and can be spared, a smoke candle is in your kit, Kaipo waits this one out, and nothing is kept
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[5, 2]], holdTurns: 6 },
      companion: { character: "ranger", at: [1, 3] },
      kaipo: false,
      quiet: true,
      gift: ["smokeCandle"],
      crewRep: { wilds: 80, court: 20 },
      test: true,
      objective: { kind: "classic" },
      text: {
        open: "Word travels. The Wilds think well of you, and one of theirs walks in beside you. The Court sent one soldier, and he is holding his post.",
        mid: { when: { round: 3 }, text: "What will the Court and the Wilds hear of this fight?" },
        result: { player: "The crater falls quiet. The day is yours.",
          enemy: "The Court holds the crater. Word of it will travel too.",
          none: "No one wins the day. The last echoes fade across the crater." } } },

    heldCounter: { id: "heldCounter", name: "The Held Counter", minTier: 1, weight: 1,   // SC22, teaching Mystery S1: a fixed student holds its post six tiles out behind a pillar (in its trigger outlook, no shot), so the opening sets a counter and the player springs it
      arenas: ["punchbowlRim"],
      foes: { fixed: ["student"], at: [[5, 2]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A student holds the crater, and students set counters. Watch for the face-down card — walk in and spring it, or study them from afar.",
        mid: { when: { foeHolds: "on-attacked" }, text: "There — a counter face-down. Attack them and spring it, or take a hard look: the plan stays down, but what can fire, fires." },
        result: { player: "You stood through whatever they set. The crater keeps no secrets now.", enemy: "They held the crater. Next time, study them first.",
          none: "Nobody springs anything, and the round limit comes. The face-down card goes back to the dark with its holder." } } },

    thePratfall: { id: "thePratfall", name: "The Pratfall", minTier: 1, weight: 1,   // SA4a teaching: a Clown who is shoved gets +2 move next turn (Slapstick)
      arenas: ["punchbowlRim"],
      foes: { fixed: ["clown"], at: [[5, 2]] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A Clown holds the crater. Shove it and the fall becomes a run: it gains +2 move on its next turn. Watch the first heavy technique of the round — it eats two off the pie.",
        mid: { when: { round: 2 }, text: "If you pushed it, it is already closing the gap. The kitchen sink reaches four tiles, no more." },
        result: { player: "The tent folds up. The gag is over.", enemy: "It tripped you, then ran the extra two tiles, then served everything.",
          none: "Nobody falls, and the round limit comes with the pockets still full." } } },
    theSpotlight: { id: "theSpotlight", name: "The Spotlight", minTier: 1, weight: 1,   // SA4c teaching: the Burlesque Dancer taxes every eye on her; break her sight line, never start a turn beside her
      arenas: ["punchbowlRim"],
      foes: { fixed: ["burlesque_dancer"], at: [[5, 2]] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A Dancer holds the stage. If she Spotlights you, your next technique costs 4 more unless you aim it at her. Start a turn beside her and her stage presence steals a fifth of it.",
        mid: { when: { round: 2 }, text: "Every Spotlight you spend gives her Inspiration. Out of her sight she cannot Spotlight you: walls, and more than six tiles, keep you clear. Once Spotlit, only aiming at her spares you the tax." },
        result: { player: "The curtain comes down. The room breathes again.", enemy: "Every eye stayed on her, and every eye paid.",
          none: "The round limit comes with the house still watching." } } },

    theCage: { id: "theCage", name: "The Cage", minTier: 1, weight: 1,   // SA4c2 teaching: the MMA Alternate roots, holds and weathers; drag it off its tile and never trade in the pocket
      arenas: ["punchbowlRim"],
      foes: { fixed: ["mma_fighter_alternate"], at: [[5, 2]] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "An Alternate holds the cage. It roots where it stands, answers the clinch, and weathers the storm. Drag it off its tile: off its ground its blows land lighter, but the Decision still answers every one.",
        mid: { when: { round: 2 }, text: "Its chin takes the first blow light every round. Its cage ward comes back by the wall. Do not trade in the pocket while its Decision stands: every hit is answered." },
        result: { player: "The cage door swings. The grinder stays down.", enemy: "It never left its corner, and the corner never left it.",
          none: "The round limit comes with it still holding the middle." } } },

    theOpenDoor: { id: "theOpenDoor", name: "The Open Door", minTier: 1, weight: 1,   // SH4 teaching: her table is already full; striking guests loses the race
      arenas: ["punchbowlRim"],
      foes: { fixed: ["shaman"], at: [[5, 2]] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Her table is already full. Striking the guests loses the race. Reach her and the door closes.",
        mid: { when: { round: 4 }, text: "The guests are still between you. She is the one holding the door." },
        result: { player: "You reached her. The guests leave with the host.", enemy: "The table held, and you never reached the door.",
          none: "The round limit comes with the door still open." } } },

    buriedBar: { id: "buriedBar", name: "The Buried Bar", minTier: 1, weight: 1,   // SC23, teaching Mystery S2: a fixed arantxa holds its post six tiles out behind a pillar; a full bar goes face-down at turn start and fires on schedule, or waits when the radius is empty
      arenas: ["punchbowlRim"],
      foes: { fixed: ["arantxa"], at: [[5, 4]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Arantxa fights for the bar — once it is full it goes face-down. Keep your distance and it waits; step close and it fires when their turn starts.",
        mid: { when: { foeHolds: "on-turn-start" }, text: "The bar just went face-down. It fires when their turn starts with you close — or waits if there is nothing to hit." },
        result: { player: "Arantxa is down, and the crater is yours.", enemy: "Arantxa held the crater. Next time, watch the bar before you close in.",
          none: "The bar stays buried, the rounds run out, and nothing is decided." } } },

    setTable: { id: "setTable", name: "The Set Table", minTier: 2, weight: 1,   // teaching scenario for Investigate I4b (face-down reads); uncatalogued: no SC number (R-20261109-11 (4)); pooled from tier 2 like SC22/SC23
      arenas: "any",
      foes: "roll", count: [1, 2],
      objective: { kind: "classic" },
      text: {
        open: "This table loves a face-down game. What anyone sets here stays hidden until it fires, unless someone reads it first. Observe rips a set card into the open and sets it off; Investigate reads it quietly.",
        mid: { when: { round: 5 }, text: "Set your own, too: pay now, pick when it fires, and let the table wonder." },
        result: { player: "You leave the table standing, and its secrets with it.", enemy: "The table keeps its secrets, and you leave with none of them.",
          none: "Nobody reads anything. The face-down plans fade with the light, unspent and unknown." } } },
    standIn: { id: "standIn", name: "Stand-In", minTier: 2, weight: 1,   // teaching Substitution (five concepts S1); tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["punchbowlRim"],
      foes: { fixed: ["ranger"], at: [[5, 2]], holdTurns: 1 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "An archer holds the rim. Link to a sturdy ally with Stand In before the volley, or take the hit yourself. Name the Peril if you already know the channel.",
        mid: { when: { round: 3 }, text: "The link is public. A Feint trips it; an area shot walks past it." },
        result: { player: "The surrogate took what was meant for you. The rim is quiet.", enemy: "The volley found you before anyone stood in.",
          none: "Nobody linked, and the rounds ran out." } } },

    roomToRise: { id: "roomToRise", name: "Room to Rise", minTier: 2, weight: 1,   // SC24 (tier 2: MAX needs a revealed summon and a full bar, a few wins in; the tier-1 pool stays as it is), teaching MAX (MX1 Max Mitsuko + MX2 Max Genghis Khan, loop 1a1c6359d54): an open field, one foe apart from a pair, so a revealed summon has the room and a reason to rise
      arenas: ["warfareField"],
      foes: { fixed: ["student", "student", "arantxa"], at: [[11, 1], [12, 2], [12, 7]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Open ground, and one of them stands apart. Call a summon from your palace and open your Dream Space to show what it really is. With a full ultimate bar, Channel MAX: the dream pours into it for good.",
        mid: { when: { round: 3 }, text: "A revealed summon can rise further. Mitsuko wards whoever is weakest. The Khan's winged rhino needs a clear tile beside him, then rides down whoever stands alone." },
        result: { player: "The field is yours, and the dream went into something that stayed.", enemy: "The dream closed before anything rose from it. Reveal first, then pour.",
          none: "The rounds run out on open ground. Nothing rose, and nothing was decided." } } },
    quietField: { id: "quietField", name: "The Quiet Field", minTier: 2, weight: 1,   // teaching Ma (claude-five-concepts-spec M1, its "Quiet Room": no hall arena exists, so the long Warfare Field); uncatalogued, no SC number; tier 2 like SC24, so the pinned tier-1 lists stay as they are. Two kickboxers hold the far end for two turns: time to bank, then one heavy Strike
      arenas: ["warfareField"],
      foes: { fixed: ["kickboxer", "kickboxer"], at: [[13, 3], [13, 5]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A long, quiet field, and two kickboxers holding the far end. If you carry Ma, rest on purpose: Leave Space banks Stillness, and for two turns Held Breath banks each turn you end without moving.",
        mid: { when: { round: 3 }, text: "They are coming. Your next Strike spends every point of Stillness you banked, +1 a point. A shove or a spread breaks the stance." },
        result: { player: "The quiet paid. Two fighters down, and the field is still again.", enemy: "They closed before the stillness was worth anything. Bank earlier, strike once.",
          none: "The rounds run out, and the quiet holds. Nobody struck hard enough to end it." } } },
    runningTab: { id: "runningTab", name: "Running a Tab", minTier: 2, weight: 1,   // teaching Credit (claude-five-concepts-spec K1; R-20261112-13 c: the player fronts themselves; the ally version waits for the Headwaiter); uncatalogued, no SC number; tier 2 like SC24, so the pinned tier-1 lists stay as they are
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[5, 3]], holdTurns: 1 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "One soldier on the rim, and a long fight ahead of you. If you carry Credit, Fronted Tempo lends you time now, and a bigger bill comes due at your turn start after next. Spend it to win before the bill lands.",
        mid: { when: { round: 3 }, text: "The tab is open. Settle it from the menu, or finish this before the bill comes in." },
        result: { player: "You won on borrowed time.", enemy: "The bill came due before the win did.",
          none: "The rounds run out with the tab still open." } } },
    theVocation: { id: "theVocation", name: "The Vocation", minTier: 3, weight: 1,   // the maid's Vocational form, a foe-only boss (R-20261115-61, R-20261115-63); uncatalogued, no SC number; tier 3: a boss
      arenas: ["gardenCourt"],
      foes: { fixed: ["maid"], traits: { maid: ["vocational"] }, look: { maid: { name: "The Maid, Vocational Form" } } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The maid has found her vocation, and her foes are the waste. Her cleaning tools now strike, and every number is past what a person should carry: she takes far more to fall, every blow lands half again as hard, her techniques fill her ultimate faster and her focus runs deeper.",
        mid: { when: { round: 3 }, text: "To her you are the mess. Her sorting, clearing, removing and sweeping all land on you now. Spread out: her sweep hits every foe within 2 of one spot." },
        result: { player: "The Vocational maid is down.", enemy: "The Vocational maid wins. You were swept up with the rest of the mess.",
          none: "The rounds run out with the Vocational maid still standing." } } },
    theBlur: { id: "theBlur", name: "The Blur", minTier: 2, weight: 1,   // teaching True Super Speed (claude-true-super-speed-spec SS1); uncatalogued, no SC number; tier 2 like the other concept lessons
      arenas: ["canalGarden"],
      foes: { fixed: ["super_villain"], traits: { super_villain: ["superSpeed"] } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A canal runs between you and one Super Villain with Super Speed. Its steps cost half and water does not slow it, so the canal that slows anyone else does not slow it. Do not count on the water.",
        mid: { when: { round: 3 }, text: "Friction takes the speed away. Slow it, stagger it, tangle it, hurt a leg or grab it, and the blur is gone until that ends." },
        result: { player: "The Super Villain is down, speed and all.", enemy: "The Super Villain wins. Next time take the legs first: Friction is the counter.",
          none: "The rounds run out, and nobody finished it." } } },
    madeOfWhatItStrikes: { id: "madeOfWhatItStrikes", name: "Made of What It Strikes", minTier: 2, weight: 1,   // teaching the first tandem (Tandem T2b, muse-tandem-spirit-spec; R-20261115-03, R-20261115-15): the Mosaic is lent for this one battle (lend; summons.js familiarSet), never unlocked by it. Three different foes, so its tiles can fill; uncatalogued, no SC number; tier 2 like SC24, so the pinned tier-1 lists stay as they are; last in the list, so the termination files' index-mod-3 split moves no other scenario
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "kickboxer", "student"], at: [[6, 2], [6, 4], [7, 3]] },
      lend: ["mosaic"],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Tandem wing lends you the Mosaic for this battle: call it from your summons. It stays within 2 tiles of you, and part of every blow that hurts it echoes back to you. Each different foe it wounds lends it a tile and a harder hit. Observe it to learn the rest.",
        mid: { when: { round: 3 }, text: "Spread its blows: a foe it has already wounded lends nothing new. Keep it close; pulled past its leash, it strains and every tile falls away." },
        result: { player: "Three foes down. The pattern held, and the lend ends with the battle.", enemy: "The pieces scattered before the pattern was whole. Keep it close and spread its blows.",
          none: "The rounds run out with the pattern unfinished." } } },
    theAnswer: { id: "theAnswer", name: "The Answer", minTier: 2, weight: 1,   // teaching the Answer (Tandem T5b, muse-tandem-spirit-spec; R-20261122-14, R-20261122-59): the Mosaic is lent and named to teach (answerTeach), against one Oni, a boss (foes.boss), so the battle matters. Nothing is written to the account (a lent Answer is marked lent; tandem-trial.js spendNow skips it).
      arenas: ["punchbowlRim"],
      foes: { fixed: ["boss-oni"], boss: { "boss-oni": "oni" }, at: [[7, 3]] },
      lend: ["mosaic"],
      answerTeach: "mosaic",
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "One Oni, a boss, and the Mosaic lent to you for this battle: call it from your summons and keep it out. A tandem you own can answer once ever, in a battle that matters: when a blow would end you, it holds you on the brink and offers its two needs. The Mosaic's are Hold and End it. Here it only teaches: the lend ends with the battle, and your own tandems are untouched.",
        mid: { when: { round: 3 }, text: "If the Oni's blow would end you, the Mosaic waits on your word. Hold keeps you standing and unharmed for the rest of the round. End it downs the Oni once it is under a quarter of its life. Whichever need you name, the tandem is gone; asking nothing keeps it, and the blow falls." },
        result: { player: "The Oni is down. This Mosaic was on loan. When your own Answers, its room becomes a shrine with its tarot card and the Sigil of the Mosaic. Had you met him on the astral plane instead, you would have met him and not a stand-in: a boss keeps his true form there.", enemy: "The Oni wins. Only your own Mosaic can leave a shrine with its tarot card and the Sigil of the Mosaic. This one was on loan.",
          none: "The rounds run out with the Oni still standing. This Mosaic was on loan. When your own Answers, its shrine holds its tarot card and the Sigil of the Mosaic." } } },
    theGlassHall: { id: "theGlassHall", name: "The Glass Hall", minTier: 2, weight: 1,   // Tandem T6 bound place (R-20261122-15, R-20261122-66): a named-rule scenario authored from an existing arena (the Ice Court, whose sheet cracks and gives way) and the classic objective, no engine. The Mosaic is lent; three different foes, so the clean rung's condition is on the board. The named rule is the Mosaic's own third fragment (strain sheds every tile).
      arenas: ["iceCourt"],
      foes: { fixed: ["soldier", "kickboxer", "student"], at: [[6, 2], [6, 4], [7, 3]] },
      lend: ["mosaic"],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Glass Hall. Call the Mosaic from your summons: it is lent to you here if it is not yet yours. The rule of this hall is the Mosaic's own: pulled past its leash, it strains, and every shard it carries falls away. Wound three different foes without it straining, and a Mosaic of your own would climb to its clean rung.",
        mid: { when: { round: 3 }, text: "Keep it close and spread its blows. One strain and every shard is gone, and the clean battle with it. A clean Mosaic of your own that does this in a boss fight or a Trial climbs to perfect." },
        result: { player: "Three foes down in the Glass Hall. A lent Mosaic climbs nothing, and the lend ends with the battle; a Mosaic of your own climbs here as anywhere.", enemy: "The hall stays broken. Keep it close: a strain sheds every shard.",
          none: "The rounds run out with the pattern unfinished." } } },
    foolsGold: { id: "foolsGold", name: "Fool's Gold", minTier: 2, weight: 1,   // teaching the Treasure Hunter (TH1c, cursor-treasure-hunter-spec "Teaching scenario"; R-20261115-26): he is the one foe on an open map with at least 4 pickups (the terrace's own). Gold: engine/states.js relicClaim (x0.25 taken until a blow lands, states.relicGold), dropTreasure (the cracking blow drops it beside him); Finder's Keepers: engine/factions.js, his first Inspiration from a foe taking his drop. Uncatalogued, no SC number; tier 2 like the other concept lessons
      arenas: ["terraceGarden"],
      foes: { fixed: ["treasure_hunter"] },
      quiet: true,
      // No `salvage` guarantee: E.create's own placePickups runs its item, food and jar passes on a terrace (pickups.js rules; the test pins >= 4), and stacking
      // the SC17 guarantee on top duplicates ids and tiles (placePickups restarts both; loop filed by Thwartship BD, 2026-11-15).
      objective: { kind: "classic" },
      text: {
        open: "One Treasure Hunter, and treasure all over the terraces. When he steps onto an item he seizes it and turns gold, up to three times a battle: he takes a quarter of the damage until a blow hurts him, and that blow cracks the gold.",
        mid: { when: { round: 3 }, text: "Crack the gold first: any blow that hurts him, even a little, breaks it. Then hit him for real. The treasure he drops is anyone's, but the first time one of you takes it, he gains an Inspiration." },
        result: { player: "The Treasure Hunter is down, gold and all.", enemy: "The Treasure Hunter wins the terraces. Next time crack the gold first: any blow that hurts him breaks it.",
          none: "The rounds run out with the treasure still in play." } } },
    theDuelistsDeck: { id: "theDuelistsDeck", name: "The Duelist's Deck", minTier: 2, weight: 1,   // teaching Card Battler (AD1a, codex-anime-duelist-spec; R-20261122-75): the Anime Duelist is the one foe, with the auto-built deck every eligible human enemy carries (engine/cards.js buildEnemyDeck), deepened by his trait (cards.js limitsFor)
      arenas: ["terraceGarden"],
      foes: { fixed: ["anime_duelist"] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "One Anime Duelist, and a deeper deck than anyone you have met: he builds with up to 30 deck points at any level, and Card Battler raises his limit to 14 cards, 2 more than usual. The first direct damage, healing or ward of 5 or more on each instant or set card he plays lands 20% harder, at most +3; his familiars, zones and gear do not.",
        mid: { when: { round: 3 }, text: "Every card he plays is gone for the battle. Vary your answer to his Feint, and do not chase his retreat: let the deck run down." },
        result: { player: "The Anime Duelist is down, his deck spent.", enemy: "The Anime Duelist wins the duel. Next time refuse the chase and let his cards run out.",
          none: "The rounds run out with cards still in his hand." } } },
    theMosaicsOrdeal: { id: "theMosaicsOrdeal", name: "The Mosaic's Ordeal", minTier: 1, weight: 1, chainOnly: true,   // the Mosaic's Trial (Tandem T2c, muse-tandem-spirit-spec section 3; R-20261115-03, R-20261115-42): never rolled, begun from the Tandem wing (summons/tandem-wing.js); the numbers are the row's (summons-data.js mosaic.tandem.trial; a test pins that they agree)
      arenas: ["punchbowlRim"],
      foes: { fixed: [], unbound: "mosaic" },   // fixed: [] = no rolled or drawn foe; the tandem is the only one
      quiet: true,
      objective: { kind: "survive", deadline: 5, onDeadline: "win", exact: true, hero: true },
      text: {
        open: "The Mosaic stands unbound within 2 tiles of you: no user, no leash, no strain, and no blow can finish it. Stay on your feet for 5 rounds and it takes a room in your palace, with its first call free. Fall first and the Trial takes 10 of your life at the start of your next battle, though never your last point.",
        mid: { when: { round: 3 }, text: "Round three. You cannot bring it down, only outlast it: guard, give ground, and count." },
        result: { player: "Five rounds, and you are still standing. The Mosaic takes its room in your palace, and its first call is free.", enemy: "You fell before the count ran out. The Trial takes 10 of your life at the start of your next battle, though never your last point, and opens again after that battle.",
          none: "The count ends with nothing settled." } } },
    waysBetweenLesson: { id: "waysBetweenLesson", name: "The Road Only She Remembers", minTier: 2, weight: 1,   // teaching the first tenant (Exile T0a, claude-anime-exile-spec): the One Who Knows the Ways lodges with the player at Guest for this one battle (lendTenant), never housed by it
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "kickboxer"], at: [[6, 3], [7, 3]] },
      lendTenant: "aziza",
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The One Who Knows the Ways lodges with you for this battle, at Guest, and lends you her road: step up to 4 tiles to any open tile, whatever the ground costs, twice. It provokes nothing. Her keep is your first Guard of the battle: it is paid, and no guard forms.",
        mid: { when: { round: 3 }, text: "A step past a blade's reach is a step nobody swings at; walking the same way would have been. A taken or walled tile stays closed." },
        result: { player: "Both foes down. She was lent for this battle only: nothing here changes her Coherence.", enemy: "The road did not save you. Step out of reach, not just across the map: she lends it only twice a battle.",
          none: "The rounds run out, and nobody finished it." } } },
    thinIce: { id: "thinIce", name: "Thin Ice", minTier: 2, weight: 1,   // teaching breakable floors (DT2, cursor-destructive-map-tiles-spec "Teaching scenario"): one soldier on Ice Court ice; a placed or area blow cracks then drops that tile to rubble (structures.js hitBreakableFloor, terrain-data.js i). Uncatalogued, no SC number; last in the list so the termination files' index-mod-3 split moves no other scenario; tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["iceCourt"],
      foes: { fixed: ["soldier"], at: [[7, 3]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "One soldier stands on a sheet of ice. Hit that ice with a placed or area attack. A light blow only cracks it; a harder one drops the floor, and they fall with it. Untagged paving and turf will not break.",
        mid: { when: { round: 3 }, text: "Hit the ice they stand on. A light blow only cracks it; a harder one drops the floor. The paving under your feet stays whole." },
        result: { player: "The soldier is down.", enemy: "The soldier held the court. Next time hit the ice they stand on.",
          none: "The rounds run out." } } },
    highlandCholetCourt: { id: "highlandCholetCourt", name: "Highland Cholet Court", minTier: 1, weight: 1,   // NA2 (gemini-neo-andean-plaza-spec): dry stepped 0-1-2 court with all 4 Neo-Andean landmarks; Highland Facade marks +10 AP for the next turn on a vowed terrace
      arenas: ["neoAndeanPlaza"],
      foes: { fixed: ["soldier", "soldier"], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A highland cholet court steps 0-1-2 around four Neo-Andean stone landmarks. Hold a Vow on a terrace (height 1 or 2) with sight to a foe: Highland Facade pays +10 tempo at the next turn start, once a round.",
        mid: { when: { round: 3 }, text: "The low courtyard hides you; the terrace pays. Climb, keep the Vow, and look a foe in the eye." },
        result: { player: "The cholet court is yours.", enemy: "They held the terraces. Next time take the height under a Vow.",
          none: "The rounds run out on the stepped court." } } },
    lagoonWalkways: { id: "lagoonWalkways", name: "Lagoon Walkways", minTier: 1, weight: 1,   // OR2 (gemini-overwater-resort-spec): two docks, a deck grid over a lagoon, eight huts that can be wrecked; teaches Dry Footing
      arenas: ["overwaterResort"],
      foes: { fixed: ["soldier", "soldier"], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Piers over a lagoon. End a turn dry beside a hut, under a vow, and you mend up to 2 soul (Dry Footing).",
        mid: { when: { round: 3 }, text: "The huts are wood. Wreck one and the view opens, and nobody stands dry beside it." },
        result: { player: "The walkways are yours.", enemy: "They held the deck. Next time keep a hut at your side and a Vow on your lips.",
          none: "The rounds run out over the water." } } },
    theExchange: { id: "theExchange", name: "The Exchange", minTier: 2, weight: 1,   // SC25 (R-20261110-52): teaching Mystery S3 held card + RIK R1 exchange together; tier 2 so the pinned tier-1 lists stay as they are; loop 1a1c7e9e5e6
      arenas: ["punchbowlRim"],
      foes: { fixed: ["student"], at: [[5, 4]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A student holds the crater, and they set face-down cards. A card that only wounds you can still be the first half of a kill: they reveal it, then finish with a cheap blow, and the bar stays unspent.",
        mid: { when: { foeHolds: "manual" }, text: "A face-down card is waiting. If it only wounds you, the rest of the kill is a cheap blow, not the bar." },
        result: { player: "The setter is down.", enemy: "They held the crater.",
          none: "The rounds run out." } } },
    declaredOrders: { id: "declaredOrders", name: "Declared Orders", minTier: 2, weight: 1,   // teaching the first far tandem (Tandem T3 rev 1, muse-tandem-spirit-spec section 4; R-20261119-01): the Homunculus is lent for this one battle (lend; never an unlock), as T2b lends the Mosaic. Appended last so the termination sixths keep their members (C11).
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "student", "wizard"], at: [[6, 2], [6, 4], [7, 3]] },
      lend: ["homunculus"],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Tandem wing lends you the Homunculus for this battle: call it from your summons. It ranges up to 8 tiles from you, and no blow that hurts it echoes back to you. It runs one declared program, written on its card for everyone to read, and it arrives running Harry the Weakest.",
        mid: { when: { round: 3 }, text: "Its program is public: the foe it hunts can see it coming. At the start of your turn, before you move or act, you can rewrite it once, from Rituals, to another of its three programs." },
        result: { player: "The three are down. The orders held, and the lend ends with the battle.", enemy: "Your foes read the orders and answered them. Next time rewrite the program at the start of your turn, before you move.",
          none: "The rounds run out." } } },
    successiveSkins: { id: "successiveSkins", name: "Successive Skins", minTier: 2, weight: 1,   // teaching the first molting tandem (Tandem T4 rework, muse-tandem-spirit-spec section 5A; R-20261121-27): the Instar is lent for this one battle (lend; never an unlock, so no form is kept). Appended last so the termination sixths keep their members (C11).
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "student", "wizard"], at: [[6, 2], [6, 4], [7, 3]] },
      lend: ["instar"],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Tandem wing lends you the Instar for this battle: call it from your summons. It arrives as a Larva and keeps within 3 tiles of you. It grows by need, not by a meter: if one of your allies falls while it is out, it molts into its Pupa.",
        mid: { when: { round: 3 }, text: "As a Pupa its carapace takes 4 off every hit, and half of what it loses, at most 3 a hit, echoes to you. Fall below a quarter of your health and it molts into its Imago, which flies. A molt never goes back." },
        result: { player: "The three are down. The lend ends with the battle, and the Instar keeps no form it reached.", enemy: "Your foes broke you before it could grow. Next time call another ally beside it: an ally falling while it is out is what makes it molt.",
          none: "The rounds run out." } } },
    theInstarsAnswer: { id: "theInstarsAnswer", name: "The Instar's Answer", minTier: 1, weight: 1, chainOnly: true,   // the Instar's Trial (Tandem T5a, muse-tandem-spirit-spec slice 5; R-20261121-29, R-20261121-31, R-20261121-33): never rolled, begun from the Tandem wing; an Answer Trial of Trust. The numbers are the row's (summons-data.js instar.tandem.trial; a test pins that they agree). Appended last so the termination sixths keep their members (C11).
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "student", "wizard"], at: [[6, 2], [6, 4], [7, 3]], bound: "instar" },   // bound: the Instar fights beside the player from the start (summons/tandem-trial.js placeBound)
      companion: { character: "archivist", lf: 6 },   // the frail companion who is meant to fall: it starts at 6 LF; its fall, while the Instar is out, is the first molt
      quiet: true,
      objective: { kind: "survive", deadline: 8, onDeadline: "lose", exact: true, hero: true, molt: { tandem: "instar", form: 3 } },
      text: {
        open: "The Instar stands bound beside you as a Larva, and a frail companion stands with you. It grows only by need: when an ally falls while it is out, it becomes a Pupa; then, as a Pupa, when your health drops below a quarter, it becomes the Imago. Bring it to the Imago within 8 rounds with you both standing. If it falls, you fall, or the rounds run out, your next battle starts one summon short.",
        mid: { when: { round: 4 }, text: "Round four. Safety will not grow it. It answers need, and the need has to be real." },
        result: { player: "It reached the Imago, and you are both standing. The Instar takes its room in your palace, its first call free; it answers as a Larva, and from now on the form it reaches is kept.", enemy: "It did not reach the Imago. Your next battle starts one summon short, and the Trial opens again after that battle.",
          none: "The count ends with nothing settled." } } },
    greedigutLesson: { id: "greedigutLesson", name: "The Removal Notice", minTier: 2, weight: 1,   // teaching Greedigut (Exile G1): he arrives at the opening against a Guest tenant; the countdown bounds the fight. Appended last so earlier ids keep their place; T0a's last-pin stays.
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[7, 3]] },   // one foe, so the classic objective has someone to beat; the lesson ends when he leaves (engine/greedigut.js leave)
      lendTenant: "aziza",
      force: { opening: { type: "greedigut" } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Someone asks for a room, and a clerk in a pale coat serves a removal notice for her. You stand the countdown: he marks you with a Notice that lands at the end of the next round. Step off the mark, put an ally on it, or play dead, and when his time runs out he leaves. Blows on him become debt, never wounds. Fall while he is here and your tenant is exorcised.",
        mid: { when: { round: 2 }, text: "He is watching the clock. The number is never shown. Blows on him become debt, never wounds." },
        result: { player: "He leaves. The countdown bounded him.", enemy: "You fell while he was here: your tenant is exorcised.",
          none: "The rounds run out with the notice still open." } } },
    herGround: { id: "herGround", name: "Her Ground", minTier: 2, weight: 1,   // teaching Shardback's thorn soil (hot-build cuts F5b, cursor-hotbuilds-cuts-spec section 5; R-20261122-28): she grades, then fights on what she graded. Appended last so the termination sixths keep their members (C11); tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["quarryLedge"],
      foes: { fixed: ["shardback"], at: [[8, 5]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Shardback holds the quarry floor, and she reshapes it before she fights. Every tile she cuts or fills becomes thorn soil: her briers bite harder there, her Earth Upheaval hits anyone standing on it for half again, and a shot fired from it meets her ward whole.",
        mid: { when: { round: 3 }, text: "Look where you stand. Ground she graded is hers; fight her from open turf, off the berms she raised." },
        result: { player: "Shardback is down. The ground goes back to being ground.", enemy: "She won on ground she made. Next time keep off the tiles she graded and make her come to you.",
          none: "The rounds run out." } } },
    jailersSniff: { id: "jailersSniff", name: "The Jailer's Sniff", minTier: 2, weight: 1,   // teaching the Eldritch Intruder's hunt (hot-build cuts F6, cursor-hotbuilds-cuts-spec section 6): she reads you, then hits what she read. Appended after herGround so the termination sixths keep their members (C11); tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["quarryLedge"],
      foes: { fixed: ["eldritch"], at: [[8, 5]], holdTurns: 2 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Eldritch Intruder sniffs for a jailer, and it has decided you will do. Observe her and she still reads you back: her first look at you costs more. Verify a rumour and her next Cipher refined ignores one ward; let her scream and the cone stands revealed.",
        mid: { when: { round: 3 }, text: "Name it aloud: albedo is her weak channel. She answers ranged shots with Ossified Ward — whole only against Greedigut, half against you." },
        result: { player: "The Intruder is down. Nothing hunts you now.", enemy: "It read you, then it hit what it read. Next time name it aloud early, and do not stand where it screamed.",
          none: "The rounds run out." } } },
    chefsWelcome: { id: "chefsWelcome", name: "The Chef's Welcome", minTier: 2, weight: 1,   // teaching Chef W2 (claude-chef-hotbuild-spec section 23.3; R-20261130-04): Mise en Place + Hospitality
      // are lent as the player's pair for this battle (lendPrimary, lendConcept), so Welcome is in the kit; one soldier the game plays. Seat it within 3:
      // a whole soldier that can win rejects and fights at the table with no guard or dodge; a hurt one, out of ΦF, accepts the meal and may stand down.
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[7, 3]] },
      lendPrimary: "mise_en_place", lendConcept: "hospitality",
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Mise en Place and Hospitality are yours for this battle: you are the Chef. Walk within 3 of the soldier and cast Welcome. It chooses: accept the meal, or reject hospitality and fight you at the table where nobody can guard or dodge.",
        mid: { when: { round: 3 }, text: "A guest that is whole and can win rejects. Hurt it first, or let it spend its ΦF, and the meal looks better: a reasonable guest that eats with you would rather stand down than hurt you." },
        result: { player: "The table was set, and the battle is yours.", enemy: "The soldier refused the meal and won the fight. Next time set the table when it is hungry.",
          none: "The rounds run out." } } },
    whatWasForetold: { id: "whatWasForetold", name: "What Was Foretold", minTier: 2, weight: 1,   // teaching Prophecy S2 (muse-prophecy-spec; R-20261124-20, and R-20261115-55: "S2 Augury carries it"): Augury is lent as the player's
      // secondary for this battle (lendConcept) against one soldier. Cast the Lots or Double Meaning seals a prophecy; the soldier's own next turn makes one reading true, or none.
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[7, 3]] },
      lendConcept: "augury",
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Augury is yours for this battle. Cast the Lots, or strike with Double Meaning, and a prophecy settles on the soldier: whichever of its readings the soldier's next turn makes true is the one that comes to pass.",
        mid: { when: { round: 3 }, text: "The readings are public: the soldier can choose which one comes true, or stand and guard so that none does. A prophecy that nothing fulfils is a miss." },
        result: { player: "It went the way it was foretold.", enemy: "The soldier chose its road. Next time, seal the reading it cannot avoid.",
          none: "The rounds run out." } } },
    whatTheyMeanToDo: { id: "whatTheyMeanToDo", name: "What They Mean to Do", minTier: 2, weight: 1,   // teaching Rigs RG1 (claude-rigs-spec section 3, "Read the room"; that id is taken by the crew lesson, so this one has its own): an Officer rig is lent for this battle (lendGear; never an unlock). Appended last so the termination sixths keep their members (C11)
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "student"], at: [[7, 3], [4, 5]] },   // both in sight of the spawn (the pillars hide (6,2) and (6,4)), so the first turn can Forecast
      lendGear: { id: "officer-card-1", passive: { computeAdd: 2 } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "You carry an Officer rig for this battle: two Forecasts (three if you hold Hardware), under Investigate at the start of your turn. Forecast shows what a foe means to do next. Use it before you commit.",
        mid: { when: { round: 3 }, text: "A Forecast is their own plan, run on the board as it stands. Move first or change the board, and the plan can change with it." },
        result: { player: "Both are down. The rig goes back where it came from.", enemy: "They did what they meant to. Next time Forecast before you step in.",
          none: "The rounds run out." } } },
    friendWhoTestified: { id: "friendWhoTestified", name: "The Friend Who Testified", minTier: 2, weight: 1,   // teaching the vouch (Bonds B6, claude-bonds-spec 1.9 and beat 4; R-20261123-06, R-20261123-07): Jatayu's pact is lent for this battle and a Magistrate opens court on the player before the first round over one staged charge (law/courtroom.js stageHearing). The count is not a true act, so honest Jatayu speaks. Nothing is written to the account
      arenas: ["gardenCourt"],
      foes: { fixed: ["magistrate"], at: [[7, 3]] },
      lendVouch: { id: "jatayu", name: "Jatayu", honest: true, broken: false },
      stageHearing: { by: "magistrate", count: { grade: "witnessed", severity: 1, real: false, label: "the missing map" } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Magistrate calls court before a blow is struck: you are charged over the missing map. Jatayu's pact is lent to you for this battle. In the courtroom, Vouch has him speak for your character: favor +2, and the charge keeps its grade. Once a trial, never on a sworn count, and an honest friend refuses when a promise to him stands broken or he saw the act.",
        mid: { when: { round: 3 }, text: "When the court adjourns, the Magistrate is an ordinary foe. A pact of your own vouches the same way at any trial where you are the accused, and the Bonds window remembers whether he spoke." },
        result: { player: "The Magistrate is down. A lent pact writes nothing; a Full Bond of your own would remember this hearing.", enemy: "The Magistrate wins. Next time, let Jatayu speak before the charge is heard out.",
          none: "The rounds run out with the Magistrate still standing." } } },
    underTheCanal: { id: "underTheCanal", name: "Under the Canal", minTier: 1, weight: 1,   // teaching Sunken Ruins BD1 (specs/SUNKEN_RUINS.md section 7): Warden starts on canalGarden water against a Swimmer foe; hint names Dive, breath, and that surfacing brings everyone up. Appended last (C11) until RT1b
      arenas: ["canalGarden"],
      foes: { fixed: ["sailor"], at: [[7, 3]] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Standing in the canal opens Dive under Rituals: drop into the drowned seabed below the water. Watch your breath before the deep starts taking your air, and climb the rope to Surface — when the first diver surfaces or falls, the water closes and everyone below comes up alive.",
        mid: { when: { round: 3 }, text: "A swimmer holds breath longer below than a land fighter. Keep an eye on your air and make for the rope before it runs out." },
        result: { player: "The canal is yours, above and below.", enemy: "The swimmer took the water. Next time watch your breath and use the rope.",
          none: "The fight runs out along the canal." } } },
    bigGame: { id: "bigGame", name: "Big Game", minTier: 2, weight: 1,   // teaching the Big Game Hunter (H3d, claude-big-game-hunter-merge-spec section 17; R-20261123-30, R-20261123-41): she fights beside the player (companion) on Quarry Ledge, against the giant and two small foes that can shove her. Appended last so the termination sixths keep their members (C11); tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["quarryLedge"],
      foes: { fixed: ["kumbhakarna", "mutant_boar", "animalTamer"], at: [[8, 5], [7, 2], [9, 3]], lf: { kumbhakarna: 100 } },   // random-foe-1 is the giant, the bounty's mark, at 100 LF (the two small foes keep the 38 share; R-20261123-43); the boar's Runaway Mass and the Tamer's Resonant Pulse both knock her about
      companion: { character: "big_game_hunter" },   // no lf: she starts at her own maximum
      quiet: true,
      objective: { kind: "bounty", deadline: 12, onDeadline: "lose", targetId: "random-foe-1" },   // the clock: bring the giant down by round 12 (objectives.js bounty; targetId names him)
      text: {
        open: "The Big Game Hunter fights beside you, and the big game sleeps on the ledge: Kumbhakarna, the giant. Bring him down within 12 rounds. His Giant's Reach is a line attack, and she can catch a line with Read the Charge: caught from her Quarry, it leaves her Charged, and her next Strike, Cross Reference or Apex on him deals x1.5.",
        mid: { when: { round: 3 }, text: "The boar and the Tamer can shove her, and a shove knocks her Charge loose unless she has planted her feet. Keep them off her while she works on the giant." },
        result: { player: "The giant is down. That was the big game.", ways: { terms: "The giant comes to terms, and the ledge is quiet.", alive: "The giant is taken alive. That was the big game.", cleared: "Nobody is left to fight, and the ledge is quiet." }, enemy: "The giant still stands. Next time keep the boar and the Tamer off her: a shove knocks her Charge loose.",
          none: "The rounds run out with the giant still standing." } } },
    theDivineEmissary: { id: "theDivineEmissary", name: "The Divine Emissary", minTier: 1, weight: 1, chainOnly: true,   // Room of Trials RT1b (spec section 8; R-20261127-19): the untamable chamber, begun from the Room (web/combat/summons/room-of-trials.js); the numbers are the row's (survive 5, punchbowlRim). Never rolled. Appended last (C11)
      arenas: ["punchbowlRim"],
      foes: { fixed: ["boss-emissary"], boss: { "boss-emissary": "emissary" }, at: [[7, 3]], aggressive: true },
      quiet: true,
      objective: { kind: "survive", deadline: 5, onDeadline: "win", exact: true, hero: true },
      text: {
        open: "The Divine Emissary stands unbound at the far end of the hall: no user, no leash, no strain, and it cannot be tamed. It learns the channels you strike it with and hardens against the repeated ones, and it does not pause, study, or wait: it closes. Stay on your feet for 5 rounds. Fall first, or leave after it begins, and you leave Disheartened: your ΦF recovery is hindered by 10% in your next battle. Refusing costs nothing.",
        mid: { when: { round: 3 }, text: "Round three. It has your measure in every channel you repeated: vary the blow or stop feeding it the same one, and keep clear of its reach." },
        result: { player: "Five rounds, and you are still standing. The chamber bows but keeps its occupant: nothing is tamed, and nothing is learned. The adaptation died with the Trial.", enemy: "You fell before the count ran out. The chamber keeps its occupant, and your adaptation with it: nothing you showed it leaves this hall. You leave Disheartened.", none: "The count ends with nothing settled." } } },
    theManticoreHeals: { id: "theManticoreHeals", name: "The Manticore Heals", minTier: 2, weight: 1,   // teaching Instantaneous Regeneration IR3 (claude-instant-regeneration-spec; R-20261122-77, -78, -81, -82): Boss Frogan regenerates 20 LF every turn unless poisoned; nettles on the field and the Tainted Blade vow both stop it. Appended last (C11); tier 2 so tier-1 lists stay pinned
      arenas: ["gardenCourt"],
      foes: { fixed: ["boss-frogan"], boss: { "boss-frogan": "frogan" }, at: [[7, 3]] },
      wild: [{ kind: "nettleCaterpillar", near: "host", reason: "it was on the garden's leaves all along" }],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Frogan is here as an Omega threat, and his flesh knits back every turn, faster than ordinary blows wound him. Any poison stops the regeneration completely: swear Tainted Blade under Vows, then draw blood with a technique, or turn the giant nettle caterpillar on the garden's leaves against him. When his ultimate bar fills he opens a Featherfall Rift that lets a few creatures through, one a round, until it is spent: strike the portal closed, or bring him down and everything that came through leaves with it.",
        mid: { when: { round: 3 }, text: "Keep poison on him before his turn starts. While poisoned he heals nothing; once it wears off, swear Tainted Blade again and draw blood with a technique, or lure him into the nettles." },
        result: { player: "Frogan is down. Poison broke the loop.", enemy: "Frogan outlasted you. Next time keep poison on him so his regeneration never runs.",
          none: "The rounds run out with Frogan still knitting himself back together." } } },
    flatInterior: { id: "flatInterior", name: "Flat Interior", minTier: 2, weight: 1,   // teaching Warp Metric (WM4, teleportation-master-spec section 16; R-20261203-34): Greedigut holds it; he names an Alcubierre Run, a wall on the line stops him short. Appended last (C11); tier 2 so tier-1 lists stay pinned
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[7, 3]] },   // one foe for the classic objective, as The Removal Notice; the lesson ends when his countdown does
      lendTenant: "aziza", lendPrimary: "barrier",   // a borrowed tenant brings him; Barrier lent as the primary for this battle only, so Shield Wall can stand on his line
      force: { opening: { type: "greedigut" } },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The clerk in the pale coat is back, and space bends for him. With a full bar he may name an Alcubierre Run: a straight line he cannot change, landing at the start of his next turn, with a Bow Shock on the three tiles beyond. Barrier is yours for this battle: raise a Shield Wall on his line and he stops short at the last open tile.",
        mid: { when: { round: 2 }, text: "Watch for the named line. Space moves; he does not. A wall on it stops him short, and the shock falls where he stops." },
        result: { player: "The fight ends with you standing. Space moved; you did not.", enemy: "You fell. Next time put a wall on the line he names, and stand off it.",
          none: "The rounds run out with the notice still open." } } },
    theMusicStops: { id: "theMusicStops", name: "The Music Stops", minTier: 1, weight: 1,   // teaching Heirlooms II HW1 (claude-resonant-heirlooms-2-spec section 2, R-20261202-59): a lent beloved Guqin; Tune, then the striker's hits roll your song
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[5, 2]] },
      lendInstrument: { id: "guqin", tier: "refined", soul: "noble", care: 20 },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A beloved Guqin is lent to you for this fight. Tune the Strings holds one charge for your refined piece, and while you hold it you are playing: every hit that wounds you can stop the music and lose the charge.",
        mid: { when: { round: 2 }, text: "Tune when the soldier cannot reach you, and spend the charge before he closes. A hit between the Tune and the piece is the risk; a basic performance holds nothing to break." },
        result: { player: "The last note lands. The soldier is down.", enemy: "He hit you between the Tune and the piece.",
          none: "The rounds run out with the strings still humming." } } },

    // Sumo match S1 (cursor-sumo-match-spec; R-20261109-20, R-20261115-53): one bout on a dohyō laid over Tileset Court's centre dais. TR2
    // (R-20261226-16): `picks` makes it a run of hidden picks, Charge, Grip or Sidestep (modes/sumo-picks.js); lose one at the edge and you are out. The Yokozuna is the featured foe (Decision 2).
    sumoBout: { id: "sumoBout", name: "Sumo Match", minTier: 1, weight: 1,
      arenas: ["tilesetCourt"],
      dohyo: { name: "Dohyō Court", centre: [6, 4], radius: 2.5, apron: 3.7, marks: [[5, 4], [7, 4]], picks: true },   // 21 clay tiles, a turf apron round them
      foes: { fixed: ["oni_yokozuna"] },
      quiet: true,
      mode: "sumo",
      objective: { kind: "classic" },
      text: {
        open: "Salt on the clay, a ring of straw, one opponent. Charge beats Grip, Grip beats Sidestep, Sidestep beats Charge. Watch what they do after each pick.",
        mid: { when: { habitNamed: true }, text: "They have a habit. Watch what they do next." },
        result: { player: "The bout is yours.", enemy: "The bout goes to the other corner.", none: "Nobody takes the bout." } } },

    theRingOfLaw: { id: "theRingOfLaw", name: "The Ring of Law", minTier: 2, weight: 1,   // teaching Bearer Law BL1 (claude-bearer-law-spec; R-20261204-01): Magistrate walks with a Commandment on line against a mostly-line kit (Sightline + Barrier lent). Appended last (C11); tier 2 so tier-1 lists stay pinned
      arenas: ["punchbowlRim"],
      foes: { fixed: ["magistrate"], at: [[2, 3]] },
      lendPrimary: "sightline", lendConcept: "barrier",
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Magistrate stands before you with a Commandment raised on line techniques. Sightline and Barrier are yours for this battle: every line technique cast inside her ring costs extra effort and writes a breach on the ledger. Step out of the ring, switch to another delivery, or pay the price.",
        mid: { when: { round: 2 }, text: "Her ring moves with her body. Watch the tiles around her: step clear before you shoot a line, or answer with a signal or a wall." },
        result: { player: "The Magistrate falls, and her Commandment passes to the one who felled her.", enemy: "The Magistrate held the court and wore you down. Next time step out of her ring or switch delivery.",
          none: "The rounds run out with the Magistrate still standing." } } },

    // Two Clocks (Rival Aims RA4, claude-rival-aims-spec; teaching scenario): a hold aim races the player's survive clock.
    // Step next to the holder to stop their mark while lasting out your own. Quiet duel; exact deadline so the lesson stays short.
    twoClocks: { id: "twoClocks", name: "Two Clocks", minTier: 1, weight: 1,
      arenas: ["canalGarden"],
      foes: { fixed: ["student"], at: [[6, 3]], rivalAim: { student: {
        id: "holdTheMark", label: "Hold the Mark", kind: "hold", need: 4, tile: [6, 3],
        consequence: { kind: "defeat" },
        counter: "Stand beside the holder to stop the clock",
        reveal: "Stand beside the holder to stop the clock. If the mark fills first, their side wins.",
      } } },
      quiet: true,
      objective: { kind: "survive", deadline: 8, onDeadline: "win", exact: true },
      text: {
        open: "Two clocks race. Yours is to last; theirs is to hold the mark. Step next to the holder to stop their clock, and still be standing when yours runs out.",
        mid: { when: { round: 3 }, text: "Their clock only advances when nobody stands beside them on the mark. Close the gap." },
        result: { player: "You held out, and their clock stayed short.", enemy: "Their mark filled. The field is theirs.",
          none: "Neither clock finished cleanly." } } },
    // Across the Field (C3t; claude-math-combat-spec C3, MATH_COMBAT.md:222; R-20261206-10). Teaching Long Reach: Arantxa starts six
    // tiles from the player, and Always by Your Side still fires when the player Guards beside the soldier; she pays the distance
    // past four in ΦF. Appended last: the termination split is by index, so no other scenario moves. Open map: punchbowlRim (player at
    // (0,3), the open row at y=3 is walkable from x=0 to x=10).
    acrossTheField: { id: "acrossTheField", name: "Across the Field", minTier: 2, weight: 1, chainOnly: true,
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier"], at: [[1, 3]], holdTurns: 3 },
      companion: { character: "arantxa", at: [6, 3] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Arantxa stands six tiles off across the open ground, and a soldier is beside you. Guard while it is next to you: Always by Your Side teleports Arantxa behind you, and she fires over your shoulder. She has to cross the field to do it.",
        mid: { when: { round: 3 }, text: "Her reach is eight tiles, and every tile past four costs her one ΦF. Within four it is free." },
        result: { player: "The soldier is down. Arantxa crossed the whole field and paid for the tiles past four.", enemy: "The soldier wins. Guard beside it again, and let Arantxa reach across.",
          none: "The rounds run out with the soldier still standing." } } },
    // Three Petals (C2t; claude-math-combat-spec C2, MATH_COMBAT.md:221; R-20261206-05, R-20261206-07, R-20261206-14). Teaching the
    // Corolla: a Sightline fighter (primary Sightline lent, secondary Harmony lent) calls two Sightline stand-in summons (Cat-Owl:
    // Sightline + Stealth; The Raven: Inference + Sightline) against a pair. summonSlots: 2 lets both be out for this battle only.
    // Appended last so the other records keep their index order; shard l holds it (termination-shards.mjs).
    threePetals: { id: "threePetals", name: "Three Petals", minTier: 2, weight: 1, chainOnly: true,
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "soldier"], at: [[6, 2], [6, 4]] },
      lendPrimary: "sightline", lendConcept: "harmony",
      lend: ["cat_owl", "raven"],
      summonSlots: 2,
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Two Sightline summons are lent to you for this battle, and a pair of soldiers waits across the rim. Call both: a Sightline fighter with two Sightline summons standing close forms a Corolla, and their Sightline techniques hit harder.",
        mid: { when: { round: 3 }, text: "A Corolla breaks when a member is knocked more than four tiles from the others, or falls. Keep the three together, and keep the soldiers from knocking one of them out of reach." },
        result: { player: "The pair is down. The formation held, and the summons go back when the battle ends.", enemy: "The soldiers win. Keep the two summons close, and keep Sightline on the core.",
          none: "The rounds run out with the pair still standing." } } },
    // Grounded (Orgonite reactions S1, claude-orgonite-reactions-spec section 4; R-20261122-03). Teaching Ground the Dream: two
    // Posterity suits, each drilled by crew with one puck, against the Warden with Napoleon lent. Opening a Dream Space in their
    // sight drops a tower beside her. Drawn by the random roll from tier 2 (not chainOnly, so it has a door; LESSONS.md, "the
    // teaching scenarios had no door"). Appended last so the other records keep their index order; shard l holds it.
    grounded: { id: "grounded", name: "Grounded", minTier: 2, weight: 1,
      arenas: ["punchbowlRim"],
      foes: { fixed: ["leviathan_suit", "orgonite_trooper"], at: [[6, 2], [6, 4]] },
      lend: ["napoleon"],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Two Posterity suits wait across the rim, and Napoleon is lent to you for this battle. Their suits carry orgonite: open a Dream Space where either can see you, and one drops a tower beside you before the dream takes hold.",
        mid: { when: { round: 3 }, text: "Inside a tower's field the dream has no grip: its boosts pause, Channel MAX is refused, and summons do not reveal. Break the tower (24 HP) or step out of its reach, two tiles every way." },
        result: { player: "Both suits are down. The dream got its grip back.", enemy: "The suits win. Open the dream out of their sight, or break the tower first.",
          none: "The rounds run out with the suits still standing." } } },
    // Born Ready (Vivipary VV1, muse-vivipary-spec): a red mangrove on the canalGarden west bank beside shallow water (6, 9).
    // Appended last so the other records keep their index order; shard m holds it (termination-shards.mjs).
    bornReady: { id: "bornReady", name: "Born Ready", minTier: 1, weight: 1,
      arenas: ["canalGarden"], quiet: true,
      foes: { fixed: ["student", "ranger"], at: [[13, 5], [13, 3]], holdTurns: 1 },
      plants: [{ type: "mangrove", at: [5, 9] }],
      objective: { kind: "classic" },
      text: {
        open: "A red mangrove leans over the canal. Study it, commune with it, and keep it near the water: what it drops is already yours.",
        mid: { when: { round: 3 }, text: "Its propagule ripens over two of its turns. Stand near the shallows so it drops into the water, where the young mangrove roots stronger and gives cover." },
        result: { player: "The canal bank holds, and the young mangroves stay rooted in the shallows.", enemy: "The far bank takes the canal, leaving the mangroves to the tide.",
          none: "The rounds run out along the canal." } } },
    // Hold the Line (AG2, claude-arctic-guardian-spec section 3, titled "The Frost Line" there; R-20261202-21, R-20261212-15). Teaching the Arctic Guardian's two-tile guard: the player and the Tofu Archer, both on
    // Sightline + Threshold, against her and one soldier who starts past her two-tile guard. Day and a clear sky: no night wildlife walks in, and heat (Cold-Born) is not part of the lesson.
    // Appended last so the other records keep their index order; shard m holds it (termination-shards.mjs).
    holdTheLineLesson: { id: "holdTheLineLesson", name: "Hold the Line", minTier: 2, weight: 1,
      arenas: ["punchbowlRim"], phase: "day", weather: "sunny", quiet: true,
      foes: { fixed: ["arctic_guardian", "soldier"], at: [[8, 3], [5, 1]], holdTurns: 1 },
      companion: { character: "tofu_archer" },
      lendPrimary: "sightline", lendConcept: "threshold",
      objective: { kind: "classic" },
      text: {
        open: "The Arctic Guardian has sent a soldier out ahead of her. You and the Tofu Archer both shoot from a distance: Sightline and Threshold are lent to you for this battle. Her guard reaches two tiles, so shoot the soldier while they stand apart from her, and keep three tiles off yourself.",
        mid: { when: { round: 3 }, text: "Anyone beside her is hard to hit: she can step in, take the shot, and mark whoever fired. If she calls Winter Wolf, the first of her foes each round to end a move inside her line is bitten. The line reaches two tiles, or three when she has Inspiration to spend." },
        result: { player: "Both are down. A guard only covers what stands close to it.", enemy: "The Arctic Guardian holds the field. Next time shoot whoever stands apart from her, and keep out of her line.",
          none: "The rounds run out with the field still contested." } } },
    // Out of the Shadow (DE2, claude-dark-elf-warrior-spec; R-20261212-20/-21). Teaching the Dark Elf Warrior: smoke hides her from a shot (line and routed deliveries) and not from anything done beside her;
    // Resonant Pulse hits her there, shoves her, and breaks her chains. foes.build keeps her Stealth + Constraint build, since the Tension one has no chains. Twelve AI battles: she hid in 8 and held someone in 9,
    // and never used her ultimate, so the text does not name it. Appended last so the other records keep their index order; shard m holds it.
    outOfTheShadow: { id: "outOfTheShadow", name: "Out of the Shadow", minTier: 2, weight: 1,
      arenas: ["desertDunes"], phase: "day", weather: "fog", quiet: true,
      foes: { fixed: ["dark_elf_warrior", "soldier"], build: { dark_elf_warrior: "dark_elf_warrior-1" } }, companion: { character: "tofu_archer" },
      lendPrimary: "resonance", lendConcept: "threshold", objective: { kind: "classic" },
      text: {
        open: "The Dark Elf Warrior waits in the foggy ruins with a soldier. She fights up close and hides in her own smoke, where an aimed shot cannot find her. Resonance is lent to you for this battle: go in close and use Resonant Pulse.",
        mid: { when: { round: 3 }, text: "Resonant Pulse hits every foe beside you, seen or hidden, and shoves back any with room to move. If her chains hold you beside her, a pulse that lands breaks the hold." },
        result: { player: "The fog is only fog again. Smoke hides her from an aimed shot, not from a pulse beside her.", enemy: "The Dark Elf Warrior holds the ruins. Next time, when she is beside you, hidden or holding you, use Resonant Pulse.", none: "The rounds run out with the ruins still contested." } } },
    // Towers on the Garden (TA4t, claude-drone-tower-art-spec T9; R-20261213-01). Teaching the Agent Swarm's drone towers: the player and the Tofu Archer against the Swarm, a Soldier and a Student
    // in a garden full of things to anchor to. The Swarm is held two turns, so it builds before it walks: the AI raised a tower in 24 of 24 battles and all three in 19, so the text promises no number.
    // Appended last so the other records keep their index order; shard n holds it (termination-shards.mjs).
    towersOnTheGarden: { id: "towersOnTheGarden", name: "Towers on the Garden", minTier: 2, weight: 1,
      arenas: ["terraceGarden"], phase: "day", weather: "sunny", quiet: true,
      foes: { fixed: ["agent_swarm", "soldier", "student"], at: [[8, 4], [8, 6], [8, 2]], holdTurns: 2 },
      companion: { character: "tofu_archer" },
      objective: { kind: "classic" },
      text: {
        open: "The Agent Swarm has come to wire the garden. It anchors drone towers on whatever grows or stands here. A tower fires at a foe it can see within three tiles: once when the Swarm's turn starts, and once a round when someone ends a move that close. Look where the towers stand before you walk in.",
        mid: { when: { round: 3 }, text: "A tower has no life of its own. Strike what it stands on until that breaks, and the tower falls with it. A small shrub gives way far sooner than stone. Point at a towered tile to see whose it is and how many still stand." },
        result: { player: "The garden is quiet again. With the Swarm down, nothing is left to give its towers orders.", enemy: "The Swarm's side holds the garden. Next time break what a tower stands on, or keep more than three tiles away, before you close in.",
          none: "The rounds run out with the garden still contested." } } },
    // Powder and Cover (GU3, claude-gun-system-spec section 6). Two pistol foes ~5 tiles out; hedge / planter (berm) / roots (rubble) on the approach.
    // Appended last; shard n holds it (m fills with DE2 / outOfTheShadow on the 1.3.596 tree).
    powderAndCover: { id: "powderAndCover", name: "Powder and Cover", minTier: 1, weight: 1,
      arenas: ["punchbowlRim"], quiet: true,
      foes: { fixed: ["soldier", "soldier"], at: [[5, 2], [5, 4]], tool: "flintlockPistol" },
      plants: [{ type: "mockOrange", at: [2, 3] }, { type: "planter", at: [3, 3] }, { type: "roots", at: [4, 1] }],
      objective: { kind: "classic" },
      text: {
        open: "Two soldiers hold the crater with flintlocks. A shot reaches up to 4 tiles and passes a ward, but it needs a clear line, and a hedge, a planter or roots on that line take some of it. Come in behind them, then stand right beside a shooter: a gun can't fire at someone that close.",
        mid: { when: { round: 2 }, text: "Each flintlock holds 3 shots. They don't stop to reload with someone in plain sight right beside them, so stay close once you get there." },
        result: { player: "Both shooters are down. Cover takes some of a shot, and a gun is no use against someone right beside it.", enemy: "The flintlocks keep the crater. Next time come in behind the hedge, the planter or the roots, and stay beside a shooter once you reach one.",
          none: "The rounds run out with powder still in the air." } } },
    // The Short Way Down (CJ1, claude-ai-climb-jump-spec; R-20261213-14, -25). Teaching that the AI climbs and jumps: the Kickboxer starts on top of
    // the quarry's 3-level wall and comes straight off it. The Student below is there to be observed (Afraid of falling on its card). Appended last; shard n holds it.
    shortWayDown: { id: "shortWayDown", name: "The Short Way Down", minTier: 1, weight: 1,
      arenas: ["quarryLedge"], quiet: true,
      foes: { fixed: ["kickboxer", "student"], at: [[4, 1], [9, 5]] }, startAt: [5, 5],
      objective: { kind: "classic" },
      text: {
        open: "The kickboxer up there will not bother with the stairs. Standing above someone, or below them, is no longer the same as being out of reach.",
        mid: { when: { round: 3 }, text: "Watch where they can reach, not just where they can walk." },
        result: { player: "Nobody is above you now.", enemy: "They came over the edge, and you were counting on the edge.",
          none: "The wall is still there, and so is everyone else." } } },
    // Welcome Home (KA1, muse-kaipo-spec; R-20261213-72, -73). Kaipo, and what he does: curl up beside whoever rests, nibble a plant, fall asleep. Foes never pick him, so he starts tired
    // and the foe's attacks cover ground. Appended last so the other records keep their index order; shard n holds it.
    welcomeHome: { id: "welcomeHome", name: "Welcome Home", minTier: 1, weight: 1,
      arenas: ["terraceGarden"], phase: "day", weather: "sunny", quiet: true, kaipo: { lf: 5 },
      foes: { fixed: ["oil_billionaire", "student"] }, companion: { character: "archivist" },
      objective: { kind: "classic" },
      text: {
        open: "Kaipo is here, and he is a little tired. Rest within two tiles of him, with Recover or Meditate, and he comes over and curls up beside you, and you mend a little, once a round. He does the same for a friend.",
        mid: { when: { round: 3 }, text: "When he is hurt he finds a plant to nibble. Nobody here picks on him, but a wide blast can still catch him. If he runs out of strength he only curls up and sleeps." },
        result: { player: "The garden is quiet. Kaipo stretches, and comes to find you.", enemy: "They hold the garden. Kaipo stays beside you. Next time, rest while he is close.",
          none: "The rounds run out, and Kaipo is still beside you." } } },
    // Eyes in the Dark (claude-cat-owl-unlock-spec CO2): the nightReveal deed staged. Discovery is lent for this battle only
    // (lendConcept), so Survey is in the kit; one fixed ninja opens decoy into concealed when it is in range. Appended last
    // so the other records keep their index order.
    eyesInTheDark: { id: "eyesInTheDark", name: "Eyes in the Dark", minTier: 1, weight: 1,
      arenas: ["quarryLedge"], phase: "night", quiet: true,
      foes: { fixed: ["ninja"] },
      lendConcept: "discovery",
      objective: { kind: "classic" },
      text: {
        open: "Discovery is yours for this battle: Survey the dark and find what hides in it. A ninja works this ground, and it opens with a decoy before it goes concealed.",
        mid: { when: { round: 3 }, text: "What hides near you is seen when you look: Survey finds the concealed, and what the night reveals, the night remembers." },
        result: { player: "The ninja is down. The night has seen you.", enemy: "They held the quarry. The dark keeps what it is owed.",
          none: "The rounds run out, and the dark keeps what it is owed." } } },
    // Someone Is Taking Notes (claude-ai-insight-spec IN1): a Pathfinder alone studies the player, marks the weakness it finds, and goes round.
    takingNotes: { id: "takingNotes", name: "Someone Is Taking Notes", minTier: 1, weight: 1,
      arenas: ["tilesetCourt"], quiet: true,
      foes: { fixed: ["pathfinder"] }, objective: { kind: "classic" },
      text: {
        open: "The Pathfinder is looking at you the way you would look at a hillside: where is the way through?",
        mid: { when: { round: 3 }, text: "When the weak place is found, you will be told. You have one turn before it counts, and it will not be forgotten." },
        result: { player: "The notebook closes. The page about you is wrong now.", enemy: "It was all in the notebook.", none: "The notes are kept for another day." } } },
    // Aziza Familiar call teaching scenario (loop 1a2265a60f3): Aziza lodges at 50 Coherence (Steady tier: 45 base LF, 3 turns) with lendTenantFamiliar so any player can call her through Rituals -> Call a familiar without touching the account.
    azizaFamiliarLesson: { id: "azizaFamiliarLesson", name: "The Tenant Answered", minTier: 2, weight: 1,
      arenas: ["punchbowlRim"],
      foes: { fixed: ["soldier", "soldier"], at: [[6, 2], [6, 4]], holdTurns: 2 },
      lendTenant: "aziza", lendTenantCoherence: 50, lendTenantFamiliar: true, quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Aziza is lodged with you at Steady Coherence for this battle. Open Rituals and Call a familiar to bring her onto the field: her Coherence tier sets her strength and how long she stays (at Steady she fights as a standard Familiar for a few turns; at Full Coherence she is stronger and stays the whole battle). This lesson lends her for this battle only and changes nothing in your account.",
        mid: { when: { round: 3 }, text: "Call Aziza from Rituals -> Call a familiar. Below Steady Coherence she arrives Faint; at Steady she matches a standard Familiar; at Full Coherence she stays until defeated or the battle ends." },
        result: { player: "The soldiers are down, and the lend ends with the battle.", enemy: "They held the rim. Next time open Rituals and call Aziza to fight beside you.",
          none: "The rounds run out." } } },
    // Design-Build (claude-architect-engineer-spec DB2, R-20261204-39): the pair against the player with a topping-out clock.
    // Appended last: the termination split is by index, so no other scenario moves. Shard row o (termination-shards.mjs).
    designBuild: { id: "designBuild", name: "Design–Build", minTier: 2, weight: 1,
      arenas: ["terraceGarden", "punchbowlRim", "bioswaleCourt", "banyanGrove", "quarryLedge", "gardenCourt", "banyanEdgeGlade", "beretaniaCourt", "desertDunes", "hadidCourt", "iceCourt", "loiTerraces", "oculusCourt", "rillGarden", "tilesetCourt"],
      foes: { fixed: ["architect", "engineer"], aims: { architect: {
        id: "toppingOut", label: "The building tops out", kind: "count", need: 6,
        consequence: { kind: "defeat", label: "The building tops out. The client signs off." },
        counter: "Drive the engineer off the site, keep fewer than three of their walls standing, or bring one of them down",
      } } },
      objective: { kind: "classic" },
      text: {
        open: "An architect and an engineer, working from the first sketch. If the building tops out, they win. Drive the engineer off the site, or break their walls.",
        mid: { when: { aimProgress: { aim: "toppingOut", at: 3 } }, text: "The frame is halfway up." },
        result: { player: "The drawings stay drawings.", enemy: "The building tops out. The client signs off.",
          none: "Work stops at dusk; the site stays fenced." } } },
    // Kenjutsu K5 first-stance teaching scenario (muse-kenjutsu-spec#K5): a samurai duel that opens the stances for players (R-20261214-04). The open text teaches taking a stance and aiming at the open line; the foe stances on its own turn when threatened. Appended last like DB2: the termination split is by index, so no other scenario moves. Shard row o (termination-shards.mjs).
    firstStance: { id: "firstStance", name: "First Stance", minTier: 1, weight: 1,
      arenas: ["warfareField"], quiet: true,
      foes: { fixed: ["samurai"] }, objective: { kind: "classic" },
      text: {
        open: "A samurai waits with her blade held low. Take a stance of your own — Jodan high, Chudan middle, Gedan low — and watch which line she covers. Aim where she does not.",
        mid: { when: { round: 3 }, text: "The guard holds until it is broken: a grab, a throw, or a rout ends it. One line halves. The other two do not." },
        result: { player: "Your stance held and your aim was true. The guards are yours now.", enemy: "The samurai bows and keeps the field. Come back with a lower guard and a higher aim.",
          none: "Neither guard broke. The lesson keeps until the rematch." } } },

    courtIsInSession: { id: "courtIsInSession", name: "Court Is in Session", minTier: 2, weight: 1,   // Magistrate M3. The opening Statute uses the live delivery rule.
      arenas: ["punchbowlRim"], startAt: [1, 3], foes: { fixed: ["magistrate"], at: [[3, 3]] }, clear: [[1, 3], [2, 3], [3, 3]],
      lendPrimary: "sightline", lendConcept: "barrier", quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "You stand inside the Magistrate's Statute. Using the named delivery here can bring a charge. Step outside the marked tiles to avoid the zone. Divine fighters are exempt. If she calls court, answer before you fight on.",
        mid: { when: { round: 2 }, text: "If the Magistrate opens a case, weigh your defense. A charge can outlast the fight. After battle, open Your record in the Magistrate's Codex." },
        result: { player: "The Magistrate yields the field. Check Your record in the Codex to see what the court kept.",
          enemy: "The Magistrate holds the field. Open Your record in the Codex to check the charges.",
          none: "The hearing ends with the bout. Your record in the Codex shows what remains open." } } },
    // Hit squad HS4 (muse-hit-squad-spec#HS4): the team fight. chainOnly: the roll
    // never draws it (rotation shares are pinned), so the reviewers and sims
    // choose it by id; apply() seats the live roster capped by squadFieldable
    // (team size follows her side, company required) and names the live version
    // and tape in the opening line. The rare random hook in
    // engine/encounters.js fields the same five over a plain roll.
    hitSquadTeam: { id: "hitSquadTeam", name: "The Team Fight", minTier: 2, weight: 1,
      arenas: "any", chainOnly: true, foes: { squad: true, boss: { "boss-tallyman": "tallyman" } }, objective: { kind: "classic" },
      text: {
        open: "Squad 2, called by Log 13: Tallyman, Mangaka, Monkey King, Special Agent Grey, Bard.",
        mid: { when: { round: 3 }, text: "Five hunters, one call each. Read which habit is being hunted and refuse its price.",
          short: "One call per hunter. Read which habit is being hunted and refuse its price." },
        result: { player: "The squad falls back to study the tape. They will come again with a proposal.",
          enemy: "The squad stands over the field. The tape gets a new Log.",
          none: "Both sides step back. The tape stays open." } } },
    breakUp: { id: "breakUp", name: "Break-Up", minTier: 2, weight: 1,   // teaching breaking floes (DI2, claude-drift-ice-spec "Break-Up"): the player and a surveyor archer ally (R-20261221-58, ranger sprite) against two foes who board floe C; crack C under them, or ride B to meet them. Uncatalogued, no SC number; appended last: the termination split names scenarios, so no other scenario moves; tier 2 so the pinned tier-1 lists stay as they are
      arenas: ["driftIce"],
      weather: "windy",
      foes: { fixed: ["soldier", "soldier"], at: [[11, 1], [12, 1]], holdTurns: 2 },
      companion: { character: "surveyor", at: [1, 3] },
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Two foes have boarded floe C, and your surveyor walks in beside you with her bow. The Trade wind carries every floe — and everyone standing on it — the same way; the shallow fords along the top and bottom edges are slow but always open. Crack the ice under them with a placed or area blow: a light hit only cracks it, a harder one drops the tile to open water, and whoever stands on it goes swimming. Or ride floe B to meet them.",
        mid: { when: { round: 3 }, text: "Hit the floe they stand on. A light blow only cracks a tile — crack it again and it breaks; a one-tile remnant is already cracked, and breaks for 9 more." },
        result: { player: (ctx) => brokeFloes(ctx) ? "The floe broke under them, and the sea kept what it took." : "Both soldiers are down, and the floes held.",
          enemy: (ctx) => brokeFloes(ctx) ? "They held the floe, and the sea kept what the ice gave it." : "They held the floe.",
          none: (ctx) => brokeFloes(ctx) ? "The rounds run out on broken water." : "The rounds run out with the floes still whole." } } },
    // IV5. The loan ends with the battle. The two students close on even rounds and leave an opening on odd rounds.
    snowball: { id: "snowball", name: "The Snowball", minTier: 1, weight: 1,
      arenas: ["tilesetCourt"], phase: "day", weather: "sunny", quiet: true, startAt: [3, 4],
      lendPrimary: "compound_interest", lendConcept: "charity",
      foes: { fixed: ["student", "student"], at: [[7, 4], [8, 5]] },
      companion: { character: "soldier", at: [3, 5], lf: 25 },
      clear: [[3, 4], [3, 5], [4, 4], [5, 4], [6, 4], [7, 4], [8, 5]],
      objective: { kind: "survive", snowball: true, hero: true, deadline: 5, exact: true, onDeadline: "lose" },
      text: {
        open: "You have five rounds. Use Seed Capital on a free tile and stay within three tiles. Keep foes away until the ledger grows, then hit a foe with Liquidation or spend its capital helping an ally. If both students fall before your investment pays off, you lose the lesson.",
        mid: { when: { round: 2 }, text: "The students close in on even rounds and give you space on odd rounds. A foe beside the ledger can stop its growth. Look for a clear line from the ledger to your target." },
        result: { player: "You kept the investment safe until it grew and put the capital to work. The first time you win a battle beside The Investor or against him, he leaves you his own ledger. Equip it, finish studying a foe before you invest, and your first asset is harder to break.",
          enemy: "The lesson slipped away. Keep the ledger close and spend after it grows.",
          none: "Time ran out before the investment paid off." } } },
    // The Gladiatrix's lesson (claude-gladiatrix-spec GL1). Last on purpose: the termination split counts scenarios by position.
    holdYourBreath: { id: "holdYourBreath", name: "Hold Your Breath", minTier: 1, weight: 1,
      arenas: ["punchbowlRim"], phase: "day", weather: "sunny", startAt: [2, 1],   // by day: the night brings wild animals, and this lesson is one against one. Row 1: a wall stands on (3,2)
      foes: { fixed: ["gladiatrix"], at: [[6, 1]] },
      clear: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]],
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "A Gladiatrix waits four tiles off. Each new trick makes the crowd hold its breath, and lights a lamp above her. A trick she repeats counts for nothing until she cuts.",
        mid: { when: { round: 2 }, text: "Count her lamps. At two she can cut, and the cut spends them all. Step away before she does: she has to stand beside you." },
        result: { player: "The crowd breathes out, and it is looking at you.", enemy: "She made them wait for it, and they will talk about it for a week.",
          none: "The rounds run out with the whole stand still holding its breath." } } },
    // Inter-dimensional Lineage and the hunt (claude-half-breed-lineage-spec HL2). Last on purpose: the termination split counts scenarios by position.
    bornBetween: { id: "bornBetween", name: "Born Between", minTier: 2, weight: 1,
      arenas: ["punchbowlRim"], phase: "day", weather: "sunny", startAt: [2, 1],
      foes: { fixed: ["soldier"], at: [[7, 3]] },
      companion: { character: "gladiatrix", at: [2, 3] },
      clear: [[2, 1], [2, 2], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 3]],
      checkpoints: [{ id: "hunt", round: 2, label: "Round 2" }],
      force: { hunt: { type: "greedigut", hunt: true } },   // hunt: he comes for her, never for a tenant the player houses
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "The Gladiatrix fights beside you today, and half of her is from somewhere else. Blows from this Dimension do a fifth less to her. Greedigut can smell it, and he is on his way. Put the soldier down, and outlast him.",
        mid: { when: { round: 2 }, text: "Greedigut has picked someone. He marks the tile under them, and his Notice lands there at the end of the next round. Step off it, or let someone else on your side stand there and take the blow." },
        result: { player: "The soldier is down, and Greedigut has gone. Next time someone comes looking, you will know where not to stand.", enemy: "You are down. Greedigut has already moved on to the next name.",
          none: "The rounds run out, and Greedigut puts his list away." } } },
    // Duck Goliath's lesson (claude-heiress-and-goliath-rivals-spec HG2). Last on purpose: the termination split counts scenarios by position.
    fourStones: { id: "fourStones", name: "Four Stones", minTier: 1, weight: 1,
      arenas: ["beretaniaCourt"], phase: "day", weather: "sunny", quiet: true, startAt: [6, 2],   // open court three rows deep between them, so walking and running are both free choices
      foes: { fixed: ["duck_goliath"], at: [[12, 2]], lf: { duck_goliath: 130 } },   // his own life (content.js), not the share a scenario gives its foes
      clear: [5, 6, 7, 8, 9, 10, 11, 12, 13].flatMap((x) => [1, 2, 3].map((y) => [x, y])),
      objective: { kind: "classic" },
      text: {
        open: "Duck Goliath waits six tiles off with four stones on his bracers, and two are lit already. Every 2 tiles he gains on you in a turn lights one, up to 2 a turn, and each lit stone makes his fists hit harder.",
        mid: { when: { round: 2 }, text: "Running lights his stones: he only has to follow. So does letting him hold you. A small push won't move him, but a throw or a long shove puts two out." },
        result: { player: "He nods to you from the ground, and the light goes out of his stones.",
          ways: { terms: "You found the words for it. He lowers his fists and gives you the ground.", sealed: "The seal closes over him, and the ground is yours.", fled: "He leaves the ground to you, and he does not look back." },
          enemy: "He got the ground he wanted, and you were standing on it.",
          none: "The rounds run out with both of you still on your feet." } } },
    // Interact (claude-interact-spec IX1): a bench beside your start. IX2 adds its stand halfway to the foe. Appended last, as above.
    aMomentToSit: { id: "aMomentToSit", name: "A Moment to Sit", minTier: 1, weight: 1,
      arenas: ["neoAndeanPlaza"], phase: "day", weather: "sunny", startAt: [2, 6],
      foes: { fixed: ["soldier"], at: [[7, 6]], holdTurns: 1 },   // it waits a turn, so there is time to sit
      plants: [{ type: "bench", at: [2, 7] }, { type: "weaponStand", at: [4, 6] }],
      clear: [[3, 6], [4, 6]],   // nothing the map scatters stands between you and the rack
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "There is a bench right beside you. Choose Interact and sit for a moment. It takes a little of this turn and gives you more to spend on your next one, on top of what you save when you end this one. You can only hold so much, though, so sit when you have spent most of your turn.",
        mid: { when: { round: 2 }, text: "If you sat last round, you have more to spend this turn than usual. You can sit once a battle, and only when a bench is right beside you. That rack of blades and shields on the way to the soldier works once too, while it stands: stop beside it and choose Interact, and your Strikes hit harder and your Guard stops more for the rest of the fight." },
        result: { player: "The soldier is down. The bench doesn't mind the wait.", enemy: "You are down. A short rest helps most when nobody can reach you.",
          none: "The rounds run out. You could both use the bench." } } },
    // The police pursuit (muse-police-pursuit-spec PP1; Mala, R-20261219-32). `foes.door`: nobody stands opposite until the law's door seats a step's squad.
    // `steps`: branch and seats (law/roster.js), each squad's own `clock` in rounds, and how far off the way out is marked. The ordinary exits stay open through the last pair.
    broughtIn: { id: "broughtIn", name: "Wanted for Questioning", minTier: 2, weight: 1,
      arenas: "any", foes: { door: true }, noExtraFoes: true,
      objective: { kind: "pursuit", steps: [
        { branch: "police", clock: 8, exitAt: 10, seats: [{ who: "police_officer", life: 100 }, { who: "policeOfficer", life: 100 }] },
        { branch: "military", clock: 12, exitAt: 10, seats: [   // PP2, R-20261223-125, R-20261224-03: 60 life each, and one of the Soldier's two kits each
          { who: "soldier", name: "Special Operations Officer", life: 60, sprite: "special-ops-officer", gun: { name: "Service rifle", kind: "assault", range: 5, cap: 6 }, kit: { primary: "inertia", secondary: "barrier" } },   // the rifle is in the picture, so it is in the game (R-20261213-49)
          { who: "heavy_soldier", life: 60, kit: { primary: "threshold", secondary: "inertia" } }] },
        { branch: "antiDreamUnit", clock: 12, exitAt: 10, seats: [   // PP3: only clearing this pair wins
          { who: "navy_officer", life: 40 }, { who: "tech_fighter", life: 40 }] },
      ] },
      text: {
        open: "The police want you for questioning. You can fight them, you can give yourself up (it's under Talk) and let a court hear it, or you can run. The way out is marked. Running wins nothing and leaves a warrant.",
        mid: { when: { round: 3 }, text: "The way out is still marked. You don't have to win this." },
        result: { player: "Nobody is left to take you in. The street goes quiet.", enemy: "They have you now.",
          none: "Nobody is taken in today." } } },
    // The Somatic Colossus (claude-somatic-colossus-spec C1, C2). Appended last, as above.
    theBorrowedBody: { id: "theBorrowedBody", name: "The Borrowed Body", minTier: 1, weight: 1,
      arenas: ["neoAndeanPlaza"], phase: "day", weather: "sunny", startAt: [2, 6],   // seven tiles by four of open plaza: room to grow and to walk
      foes: { fixed: ["soldier", "soldier"], at: [[5, 6], [5, 7]], lf: { soldier: 70 } },   // three tiles off: the big body is slow, and nobody should have to chase. Two of them, who aim at its arms and legs
      clear: [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
      lendForm: "colossus", lendGear: { id: "borrowed-bar", passive: { startingUltimateCharge: 100 } },   // the form, and the full bar that pays for it; both for this battle only
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "Something old and green has lent you its body. Open Gear and grow the Somatic Colossus: it takes 60 of your ultimate bar and stands two tiles wide and two deep, so leave room to your right and below you. It is slow, and it hits hard. Two of its four parts maimed will break it.",
        mid: { when: { round: 2 }, text: "Its Strikes reach two tiles from any edge. The soldiers aim at its arms and legs: your status card says which parts are hurt, and only one wound a round can land. A second maimed part breaks it and leaves your next turn a short one. Letting go first is free, but you can't grow it twice." },
        result: { player: "The soldiers are down. The roots loosen, and what is left standing is you.", enemy: "Even a body that size can be brought down. The roots let you go gently.",
          none: "The rounds run out, and the green thing takes its body back." } } },
    // The Marine Chemist's lesson (gemini-marine-chemist-spec MC1): swear, lay a swale from the shallows, let it drink the shot, spend the note. Appended last, as above.
    theTideSample: { id: "theTideSample", name: "The Tide Sample", minTier: 1, weight: 1,
      arenas: ["canalGarden"], phase: "day", weather: "sunny", startAt: [6, 5], playAs: "marine_chemist",
      foes: { fixed: ["tactical_operative"], at: [[11, 5]], holdTurns: 3 },   // it keeps its tile for its first two turns, so its shot comes straight down the row
      clear: [5, 6, 7, 8, 9, 10, 11].map((x) => [x, 5]),
      quiet: true,
      objective: { kind: "classic" },
      text: {
        open: "You are the Marine Chemist today, standing in the shallows with a Tactical Operative across the canal. Swear a vow on your techniques first (giving up your Guard is price enough), because your notes only count while a promise holds. Then lay a Bioswale between you and the Operative. It drinks the first shot that crosses it.",
        mid: { when: { round: 2 }, text: "When your swale drinks a shot while your vow holds, you gain 1 Inspiration. Spend it on Reagent Catalyst, and your next Bioswale and Reagent Beam that turn cost nothing. A foe standing in water moves one tile less after the Beam." },
        result: { player: "The Operative is down, and you have a clean page of notes.",
          ways: { terms: "The Operative puts the rifle away. You both make a note of it.", sealed: "The seal closes over the Operative, and the canal is quiet.", fled: "The Operative packs up and goes. The sample is yours." },
          enemy: "You are down. A swale only stops a straight shot, and only one: lay the next before you need it.",
          none: "The rounds run out. The tide will be here tomorrow." } } },
    // The Titan-Slayer Mech (claude-titan-slayer-mech-spec TM1; engine/titan-slayer.js). Appended last, as above.
    builtForGiants: { id: "builtForGiants", name: "Built for Giants", minTier: 1, weight: 1,
      arenas: ["neoAndeanPlaza"], phase: "day", weather: "sunny", startAt: [2, 6],
      foes: { fixed: ["titan_mech", "tactical_operative", "tactical_operative"], at: [[7, 6], [6, 5], [8, 5]], lf: { titan_mech: 300, tactical_operative: 30 },
        traits: { tactical_operative: ["orgoniteDrilled"] }, look: { tactical_operative: { name: "Anti-Dream Agent" } } },   // the Mech brings Department ground troops (Mala, 2026-12-26)
        // five tiles off: in its range, and two turns' walk for the big body
      clear: [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7]],
      companion: { character: "soldier", at: [1, 5] },
      lendForm: "colossus", lendGear: { id: "borrowed-bar", passive: { startingUltimateCharge: 100 } },
      quiet: true,
      objective: { kind: "survive", deadline: 14, onDeadline: "lose", exact: true, clear: true, machine: "titan_mech" },
      text: {
        open: "Somebody built a machine for fighting giants, and you are about to be one. Open Gear and grow the Somatic Colossus. The Titan-Slayer Mech's shots do double to a giant, and once a turn it fires at your arms or legs. A clean hit ruins that limb and halves your next turn, and two ruined limbs break the body. It has four shots. When they run out it braces to reload, and hits on it do a quarter more until its next turn. Two Anti-Dream Agents walk in with it. Break the machine by round 14. When it goes down its pilot climbs out, calls for a lift, shoots and hides. His team is close, so you get one turn to stop him: stand beside him or Observe him to find him.",
        mid: { when: { round: 2 }, text: "Count its shots. It says so when it has one volley left: be close when it braces. Save your reaction for the limb shot: a dodge to a green tile gets clear, and a Guard leaves only a wound. With no reaction left and no Guard up, you take the shot whole. Let the big body go and it stops aiming at your limbs." },
        result: { player: "The machine is scrap, and whoever was inside is out of the fight. Giants have enemies now. It helps to know how they reload.",
          ways: { machine: "The machine is scrap, and that was the job. Giants have enemies now. It helps to know how they reload.", gotAway: "The machine is scrap. Its pilot got away: soldiers lifted him out before you could stop them. He has seen what you can become." }, enemy: "The machine is still standing. It was built for exactly this.",
          none: "Nobody is left to call it." } } },
    offerLesson: { id: "offerLesson", name: "The Offer", minTier: 2, weight: 1, openingOffer: true,   // O5: an invitation to a wounded ally
      arenas: ["tilesetCourt"], phase: "day", weather: "sunny", quiet: true,
      startAt: [2, 4], companion: { character: "soldier", at: [3, 4], lf: 6 },
      foes: { fixed: ["super_villain", "student", "student", "student"], at: [[6, 4], [8, 3], [9, 4], [8, 5]],
        traits: { super_villain: ["talkative", "persuasive", "greedy"] } },
      clear: [[2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [8, 3], [9, 4], [8, 5]],
      objective: { kind: "classic" },
      text: {
        open: "Four against two. Your wounded soldier is close enough to hear the Super Villain. Listen for an invitation. The soldier gets to answer.",
        mid: { when: { round: 2 }, text: "Trust and respect count when an ally weighs an offer. A tie keeps your ally with you." },
        result: { player: "You won the fight on the court.", enemy: "The other side took the court.",
          none: "The court falls quiet without a winner." } } },
    // The Maze Garden (C1t; claude-math-combat-spec C1). Teaching The Labyrinth's counter: the Hedge Witch opens with a full ultimate bar,
    // out of reach, and folds the maze around themself. A hedge has 8 LF, so a Strike of 35 effort or a level line of 8 opens a way.
    // Appended last so the other records keep their index order; shard p holds it (termination-shards.mjs).
    mazeGarden: { id: "mazeGarden", name: "The Maze Garden", minTier: 2, weight: 1, foesOpen: true,
      arenas: ["tilesetCourt"], phase: "day", weather: "sunny", quiet: true,
      startAt: [2, 4],
      foes: { fixed: ["hedge_witch"], at: [[9, 4]], build: { hedge_witch: "hedge_witch-1" }, charge: { hedge_witch: 100 } },
      clear: [[2, 4], [9, 4]],
      objective: { kind: "classic" },
      text: {
        open: "The Hedge Witch keeps a garden that folds. When the hedges rise, the way in is never on your side, and it is a long walk. You don't have to take it. A hedge is only a hedge: hit it hard, or shoot it down.",
        mid: { when: { round: 2 }, text: "An ordinary Strike only bends a hedge. Put 35 effort behind it and the hedge breaks. A strong shot across level ground breaks one too. Open the hedge in front of you and walk through." },
        result: { player: "The Hedge Witch is down, and the garden lies flat again.", enemy: "The garden keeps its shape. Next time, go through the hedge.",
          none: "The hedges fall, and nobody has won." } } },
  };

  return { SCENARIOS, LAW };
});
