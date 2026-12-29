"use strict";
// Persistent character account (Mala, 2026-10-07): every battle gives XP; summons unlock as the
// character levels up. This is the battle game's progression. In the future exploratory game,
// summons unlock narratively instead and this account carries over.
//
// Builds on the engine's existing progression (content.js `progression`: 100 XP per level, 120 for a
// victory) with 10 XP per enemy defeated (lowered from the engine's 40 on 2026-10-08), plus learning XP.
//
//   createAccount({ name, unlockOrder: "benefit" | "random", seed })
//   awardBattle(account, result)  → { account, xp, levelsGained, unlocked: [summon ids], lines: [...] }
//     result = { winner: "player"|"enemy"|"none", mode, enemiesDefeated, monstersDefeated, correctAnswers, round }
//   unlockedSummons(account)      → ids available in battle (S5: a new account's familiar loadout applied)
//   loadoutOf(account) → the loadout's familiar ids, or null for a save with no cap; setLoadout(account, id, on) → { account } | { error }
//   Levels value (W3.6): 1 perk point per level; spendPerk(account, line) spends one on the capped menu;
//     stripLevels(account, n, why) takes levels back (unspent points first, then LIFO grants, floor 1);
//     perkMods(account) → { maxLFAdd, maxAPAdd, maxPFAdd } for battle setup; titlesOf(account) lists earned titles.
//   serialize(account) / deserialize(json)   (versioned; storage is the host's job: native file via the Swift bridge)
//   recordTea(account, state) → { account, lines } (Tea T2): banks the refinement gateway legs on a real
//     victory (tech/ult from state.teaUses, capstone from state.teaSeals); anything else banks nothing.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./record.js"));
  else root.ConceptCombatAccount = factory(root.ConceptCombatCourtRecord);
})(typeof self !== "undefined" ? self : this, function (CourtRecord) {
  const VERSION = 1;

  const rules = {
    xpPerLevel: 100, victoryXp: 120,
    xpPerDefeat: 10,                                        // Mala 2026-10-08: lowered from 40 so the grind is a little longer (engine content.js to follow)
    xpPerCorrectAnswer: 10,                                 // summon questions + transfer prompts: learning pays
    xpPerMonster: 15,
    lossShare: 0.25, minLossXp: 10,                         // losing still teaches something
    // Summon unlock levels: the first summon is there from level 1, then they spread out.
    unlockLevels: [1, 2, 3, 5, 7, 9, 11, 13, 16, 20, 22, 24],   // + Goethe capstone at 22 (Muse Berry BD hot-build, 2026-10-29); + Roman Emperor at 24 (1.3.577 merge fix, Halyard IN)
    // Familiar choice S1 (specs/FAMILIARS.md T1, 12.1): under the token model a token is earned at each of these levels (the twelfth, 26, is the
    // builder's pick, FAMILIARS.md T1), spent on any familiar whose gate (familiarGates, by id) the account meets. unlockLevels above stays the
    // legacy positional schedule. familiarTokens is the switch: false = every save derives its palace from `order` exactly as before; the
    // token model runs only for an account that carries a `familiars` block, and only this flag (or createAccount({ choose: true })) writes one.
    tokenLevels: null,   // set below from unlockLevels plus level 26, so the two schedules cannot drift apart
    familiarTokens: false,
    // Familiar choice S5 (FAMILIARS.md section 5, R-20261103-22, R-20261129-23): an account made at a first launch from this build on carries
    // `familiarLoadout`; only it is capped. Every older save has no such key and keeps every familiar it owns in battle.
    familiarLoadoutCap: 3,
    neonWardenLevel: 200,   // Mala 2026-10-23: purple-neon Warden look (mirrors content.js progression; the engine draws it)
    // Levels value (W3.6): one perk point per level, spent on this capped menu. Contract slots and face-down
    // budget stay out until their systems land (no phantom lines); the tuner sets caps.
    perkMenu: {
      vitality: { name: "Vitality", per: 5, stat: "maxLF", cap: 10, text: "+5 max LF per point." },
      vigor:    { name: "Vigor",    per: 10, stat: "maxAP", cap: 5, text: "+10 max AP per point." },
      focus:    { name: "Focus",    per: 2, stat: "maxPF", cap: 5, text: "+2 max ΦF per point." },
      soulChoir: { name: "Soul Choir", cap: 1, cost: 50, text: "Hold your strongest soul of every kind at once. Without it, only your single strongest soul speaks." },   // J5 rework (D55); priced 50 (Mala, 2026-10-31: "Soul Choir should be 50 perks. It is one of the most powerful things in the game.")
      quickStudy: { name: "Quick Study", per: 1, cap: 5, text: "+1 learning XP per right answer, per point." },
      widenedPalace: { name: "Widened Palace", cap: 1, cost: 20, text: "Call one additional familiar while you stand in a Dream Space." },   // costs 20 (Mala, 2026-10-31: "20 is fine for widened")
      musedUpon: { name: "Mused Upon", per: 1, cap: 3, text: "+1 Inspiration each level, per point." },
      groundskeeper: { name: "Groundskeeper", cap: 3, text: "Gain 1 affinity chit on purchase, per point. Spent chits stay spent." },
      goodLoser: { name: "Good Loser", per: 0.05, cap: 4, text: "Keep +5% of combat XP on losses, per point." },
      mantleRack: { name: "Mantle Rack", cap: 2, requiresDeed: { id: "storyScenes", n: 3 },
        text: "Carry one more mantle (2 at rank 1, 3 at rank 2). Between story scenes, switch which you wear." },
      earlyMantle: { name: "Early Mantle", cap: 1, requiresDeed: { id: "storyScenes", n: 6 }, choice: "mantle",
        text: "Open one story mantle of your choice before its level." },
      paragonsSeat: { name: "Paragon's Seat", cap: 1, requiresLevel: 20, choice: "summon", text: "Name any summon in your order, no matter its level." },   // the lock line prints "Unlocks at 20."; the text no longer repeats it (AP-01)
      // Interaction perks S1a (claude-interaction-perks-RTB): social + Hall. Texts pinned to PERKS.md Text table.
      warmReception: { name: "Warm Reception", cap: 3, requiresDeed: { id: "persuaded", n: 2 },
        text: "Fondness counts for more when you talk: +0.02 per point of valence per rank, up to +0.25 plus 0.04 per rank." },
      nameRecognition: { name: "Name Recognition", cap: 3, requiresDeed: { id: "busks", n: 2 },
        text: "Your name carries farther: fame can reach 1 higher per rank (to 8), and each fame point adds +0.01 to your persuasion." },
      bargainHall: { name: "Bargain Hall", cap: 2, requiresDeed: { id: "hires", n: 2 },
        text: "The Hall knows you: Merc contracts and Letters of safe conduct cost 10% less per rank (never under 70% of list)." },
      crowdWork: { name: "Crowd Work", cap: 2, requiresDeed: { id: "persuaded", n: 2 },
        text: "Talking to a crowd works better: each ally still fighting beside them weakens your Talk less." },
      // Interaction perks S3c: read in random-events.js knownAllies, from the account the battle is built for.
      familiarFaces: { name: "Familiar Faces", cap: 2, requiresDeed: { id: "persuaded", n: 3 },
        text: "When a random event sends you an ally, it is more often someone you have stood beside or talked down: +10 to each one's odds per rank (the odds start at 1 to 8)." },
      // Interaction perks S1b (claude-interaction-perks-RTB): weather. Read in battle through a.perkMods.ranks (engine/turns.js heat stress).
      weatherwise: { name: "Weatherwise", cap: 2, requiresDeed: { id: "storm", n: 2 },
        text: "You read the sky for free: one place survey per rank each battle costs no action points (there must be weather to read)." },
      sunDiscipline: { name: "Sun Discipline", cap: 2, requiresDeed: { id: "sun", n: 2 },
        text: "Heat stress costs you 1 LF less per rank (3 to 2 to 1; never below 0)." },
      // Interaction perks S1c and S3b (claude-interaction-perks-RTB; R-20261206-33 keeps the 25%-with-floor skim): the skim is read in vows/debt.js, the credit markup in account/bank.js creditPct.
      cleanBooks: { name: "Clean Books", cap: 2, requiresDeed: { id: "debtsCleared", n: 1 },
        text: "The creditor takes 5% less of your pay per rank, and buying on credit adds less: 1.35 times what you are short at rank 1, 1.2 at rank 2." },
      // CVD1p (R-20261220-13). Both collectors spend the same battle allowance in engine/christmas.js.
      cycleBreaker: { name: "Cycle Breaker", cap: 2, requiresDeed: { id: "talkedHerDown", n: 1 },
        text: "Complete Talk Her Down once to unlock both ranks. Each costs 1 point. Ignore the first debt per battle at rank 1 or the first two at rank 2, shared across both foes. When a hit would collect the Christmas Villain’s debt, it clears without adding damage. A hit that does no harm never counts. The Tallyman can read or call your loan until it falls due. Then you save up to 20 AP and owe the rest. Credit and friendly loans never count." },
      // The Museum pays you (R-20261227-15): default perk cost, no deed. Read in account/bank.js patronPay.
      curator: { name: "Curator", cap: 1, text: "Patrons at the Museum leave you half as much again, rounded up." },
      // Interaction perks S3b: read in account/surgery.js removalPrice and woozyFor.
      surgeonsRapport: { name: "Surgeon's Rapport", cap: 2, requiresDeed: { id: "labVisits", n: 2 },
        text: "The Lab hurries for you. Rank 1: Woozy lasts 1 turn, not 2. Rank 2: taking out a trait costs 1.5 times its graft price, not twice (never under 180 Seeds; a weakness still costs 450)." },
      // Gun system GU2p (R-20261206-19): default perk cost, no deed. Reload and magazine readers use perkMods.ranks.
      quickHands: { name: "Quick Hands", cap: 2, text: "Reload costs 5 less action points per rank." },
      extendedMagazine: { name: "Extended Magazine", cap: 2, text: "Your guns hold 1 more shot per rank." },
      // Magistrate MJp (loop#1a2723906bd): read in law/law.js warrantRange + class-runtime.js prepared.
      longArm: { name: "Long Arm", cap: 2, text: "Your Warrant reaches 1 tile farther per rank." },
      // SA4c2p Corner Work (R-20261208-01): reads Settle In's claimed tile through settleMight.
      cornerWork: { name: "Corner Work", cap: 2, text: "+1 potency while standing on your Settle In claim, per point." },
      // The Gladiatrix GL2p (claude-gladiatrix-spec): default perk cost, no deed. Read in classes/gladiatrix.js price.
      longBreath: { name: "Long Breath", cap: 2, text: "Gladiatrix: each Suspense adds 1 more to your Measured Cut per rank." },
      // Drift Ice DI2p (claude-drift-ice-spec; R-20261206-19): read in resolve.js groundImpact (ctx.floeMul) and structures.js hitBreakableFloor.
      floeBreaker: { name: "Floe Breaker", cap: 2, requiresDeed: { id: "floeBreaks", n: 2 },
        text: "You know where ice splits: +25% damage to ice floe tiles per rank." },
      // Drift Ice DI1p (claude-drift-ice-spec; R-20261206-19): reader in conditions.js driftFloes, payout in turns.js turnIncome.
      seaLegs: { name: "Sea Legs", cap: 2, requiresDeed: { id: "floeRides", n: 3 },
        text: "Drift doesn't unbalance you: each round your floe carries you, +3 AP per rank at your next turn start." },
      // Useful Items U1p (muse-useful-items-spec): read in account/cooking.js useCost and engine/actions-items.js.
      packrat: { name: "Packrat", cap: 2, requiresDeed: { id: "usedItem", n: 2 },
        text: "You pack light and use lighter. Battle items you use cost 2 less AP per rank (never below 5)." },
      // Climb and Jump CJp (claude-ai-climb-jump-spec; R-20261206-19): default perk cost, no deed. Read in engine/actions.js climbCost.
      handholds: { name: "Handholds", cap: 2, text: "Climbing a ledge costs you 5 less action points per rank." },
      // Half-breed lineage HL2p (claude-half-breed-lineage-spec; R-20261223-28): default perk cost, no deed. Read in engine/greedigut.js landNotice.
      movingTarget: { name: "Moving Target", cap: 2, text: "Greedigut's Notice takes 10 less from you per rank." },
      // The Investor IV2: read by the Charity transfer (classes/charity.js) through perkMods.ranks. It raises what may be given, never what it costs.
      cheerfulGiver: { name: "Cheerful Giver", cap: 2, text: "Your basic gift can give 1 more Life Force per rank; you still pay every point given." },
      // Kaipo KAp (muse-kaipo-spec; R-20261213-73): read in engine/kaipo.js curlOf.
      goodCompany: { name: "Good Company", cap: 2, text: "When Kaipo curls up beside someone who rests, he mends 2 more LF per rank." },
      // Vivipary VVp (muse-vivipary-spec; R-20261206-19): read in terrain/propagule.js land() via owner.perkMods.ranks.nurseryHand; matureYoung keeps the bonus (VVq, R-20261212-07).
      nurseryHand: { name: "Nursery Hand", cap: 2, requiresDeed: { id: "communed", n: 3 },
        text: "Young mangroves your communed mangrove drops root with +3 LF per rank, and keep it when they grow." },
      // Living tiles L3p (claude-bryophyte-spec; R-20261206-19): read in engine/damage.js reconcileFields. Only moss the holder seeded counts.
      mossbond: { name: "Mossbond", cap: 2, requiresDeed: { id: "matStands", n: 3 },
        text: "Held by the mat: when you leave cushion moss you own, Cushioned stays until the end of your next move instead of ending at once. Rank 2: it stays until the end of your second move." },
      // Interaction perks S2 (claude-interaction-perks-RTB): Board/Bingo/night/verbs/cook/care. Ranks ride a.perkMods.ranks.
      huntersLicense: { name: "Hunter's License", cap: 1, requiresDeed: { id: "boardJobs", n: 3 },
        text: "The Notice Board keeps a fourth posting for you." },
      mercyLedger: { name: "Mercy Ledger", cap: 3, requiresDeed: { id: "persuaded", n: 2 },
        text: "Talking a wanted head down pays 0.05 more per rank on the Bingo Book's 1.25 rate." },
      bindersContract: { name: "Binder's Contract", cap: 3, requiresDeed: { id: "sealed", n: 1 },
        text: "Sealing a wanted head pays 0.10 more per rank on the 1.5 rate, and the capture chance for a held or broken foe starts 2% higher per rank." },
      nightShift: { name: "Night Shift", cap: 2, requiresDeed: { id: "nightWins", n: 3 },
        text: "Night is yours: concealment you cast lasts 1 more turn per rank at night." },
      fieldMedicsHabit: { name: "Field Medic's Habit", cap: 2, requiresDeed: { id: "mended", n: 4 },
        text: "MEND heals 2 more per rank, up to 14; MEND and TEND cost 3 AP less per rank, down to 15." },
      // Treasure Dig TD2p (claude-treasure-dig-spec; R-20261221-03, R-20261225-151): read in engine/actions-items.js digNo/digGround.
      secondShovelful: { name: "Second Shovelful", cap: 1,
        text: "Once per battle, pay Dig's full price to retry a tile you personally dug and missed." },
      hearthCook: { name: "Hearth Cook", cap: 2, requiresDeed: { id: "cooked", n: 4 },
        text: "Cooking in a fight costs 5 AP less per rank, down to 10 (Chef Knives go lower); at rank 2 rain does not spoil your fire." },
      keeperOfHeirlooms: { name: "Keeper of Heirlooms", cap: 2, requiresDeed: { id: "careSessions", n: 6 },
        text: "Your belongings wake sooner: they stir after 9 care at rank 1, 8 at rank 2." },
      // Interaction perks S3a: salvage and the kiln.
      salvagersEye: { name: "Salvager's Eye", cap: 2, requiresDeed: { id: "salvaged", n: 3 },   // workshop/verbtech.js salvageApFor and salvageExtra
        text: "SALVAGE costs 5 AP less per rank, down to 15, and finds 1 more common part per rank (at most 10 parts a battle)." },
      kilnHands: { name: "Kiln Hands", cap: 2, requiresDeed: { id: "crafted", n: 3 },   // read in account/crafting.js feeFor and batchFor
        text: "Firing a shard, bead or orb costs 15% fewer Seeds per rank, rounded down; at rank 2 you can fire 6 at once." },
      // Anchor and Voice AV1p: Breakwater Mason, read in engine/resolve.js Breakwater branch (stone hp 10 + 3 per rank).
      breakwaterMason: { name: "Breakwater Mason", cap: 2, requiresDeed: { id: "breakwaterCast", n: 1 },
        text: "Your breakwater stones are set deeper: +3 HP per rank." },
      wardOfTheWild: { name: "Ward of the Wild", cap: 2, requiresDeed: { id: "communed", n: 5 },
        text: "Plants answer you more warmly: +1 Gaia regard per plant communed per rank." },
      // The Investor IV1: a deed is recorded when a ledger reaches maturity.
      patientCapital: { name: "Patient Capital", cap: 2, requiresDeed: { id: "matureLedgers", n: 2 },
        text: "Your ledgers hold 2 more LF per rank." },
      // AI Insight INp (claude-ai-insight-spec; R-20261206-19): Hard to Read perk, read in engine/damage.js InsightMarks.
      hardToRead: { name: "Hard to Read", cap: 2,
        text: "A weakness an enemy has marked on you adds 10% less per rank." },
      // Kenjutsu Kp (muse-kenjutsu-spec; R-20261206-19): stance perks, read in engine/damage.js and engine/actions-strike.js.
      rootedStance: { name: "Rooted Stance", cap: 2, requiresDeed: { id: "stanceHold3", n: 1 },
        text: "While you hold a stance, the first hit on your covered line each round deals 1 less LF per rank." },
      riposte: { name: "Riposte", cap: 1, requiresDeed: { id: "stanceHeavyAnswer", n: 1 },
        text: "After you answer a heavy attack from a stance, your next Strike this battle gets +2 potency." },
      // Overwater Resort OR2p (gemini-overwater-resort-spec; R-20261206-19): Dry Shod perk, read in engine/turns.js Dry Footing.
      dryShod: { name: "Dry Shod", cap: 2, requiresDeed: { id: "dryFooting", n: 2 },
        text: "Standing dry under a vow mends more: Dry Footing mends +1 soul per rank." },
    },
    titles: [{ level: 5, name: "Blooded" }, { level: 10, name: "Veteran" }, { level: 20, name: "Paragon" }, { level: 40, name: "Mythic" }],
  };

  rules.tokenLevels = [...rules.unlockLevels, 26];

  // "Benefit" order: most forgiving and broadly useful first; situational next; double-edged last.
  const benefitOrder = [
    { id: "mitsuko",            why: "Heals and protects; forgiving while you learn." },
    { id: "perimeter_guardian", why: "Answers whatever hit you; pure defence." },
    { id: "napoleon",           why: "Follows your lead: focus fire on your target." },
    { id: "the_king",           why: "Strong damage reduction, at the cost of his own movement." },
    { id: "genghis_khan",       why: "Mobility for the whole side; rewards open maps." },
    { id: "zherm",              why: "Area damage plus healing, if you position allies in the burst." },
    { id: "kobe",               why: "Big single-target damage, but locks him in." },
    { id: "aristotle",          why: "Situational: strips walls, wards, parries and delayed strikes." },
    { id: "little_king",        why: "Control that enemies can resist by guarding." },
    { id: "inner_child",        why: "Changes the rules for everyone, enemies included: an expert's tool." },
    { id: "goethe",             why: "The complete striving: roots, a nova, and three ascending forms." },   // Goethe hot-build (Muse Berry BD, 2026-10-29): capstone unlock, existing levels untouched
    { id: "roman_emperor",      why: "Sovereign poise: calls allies to stand firm under fire." },   // Roman Emperor S1 (1.3.577 merge fix, Halyard IN): level-24 unlock beside senate bond
    { id: "raven",              starter: true, why: "Flies ahead and sees what you cannot." },   // Raven K2 (FAMILIARS.md 13, O3): the shared starter, in every palace from the first call; no gate, no token, never positional
  ];

  // Gates by id (FAMILIARS.md 12.1): nothing reads a position in `order` for a familiar's gate under the token model, so a twelfth id appended
  // by reconcileOrder cannot inherit the wrong level. The eleven values are today's positions in unlockLevels (a test pins that they agree).
  // Dream gates (DREAM-FAMILIARS.md section 3, D1; decided 2026-11-05): the 7 ready enemy-dreams, keyed by bare key. Picks carry
  // them prefixed (`enemyDream:<key>`) in the one interleaved list, so the T5 strip crosses palace and dream picks in choose order.
  const dreamGates = { ghost: 4, skeleton: 6, zombie: 8, mummy: 12, vampire: 16, werewolf: 20, frankenstein: 24 };
  const dreamKey = (id) => typeof id === "string" && id.startsWith("enemyDream:") ? id.slice(11) : null;
  const gateOf = (id) => familiarGates[id] ?? dreamGates[dreamKey(id)];
  const isFamiliar = (id) => typeof id === "string" && (Object.prototype.hasOwnProperty.call(familiarGates, id) || Object.prototype.hasOwnProperty.call(dreamGates, dreamKey(id)));
  const familiarGates = { mitsuko: 1, perimeter_guardian: 2, napoleon: 3, the_king: 5, genghis_khan: 7, zherm: 9, kobe: 11, aristotle: 13, little_king: 16, inner_child: 20, goethe: 22, roman_emperor: 24,
    cat_owl: 7, magical_slug: 9, monkey_companion: 11 };   // FW1 (cursor-familiar-art-wave-spec, R-20261123-28): token-only, never in benefitOrder or unlockLevels; CO2 (claude-cat-owl-unlock-spec): the Cat-Owl is also earned by the nightReveal deed
  // Gate why lines for token-only familiars (FW1): the picker's one-liner for an id benefitOrder does not carry (the pin there iterates benefitOrder only).
  const FAMILIAR_WHY = {
    cat_owl: "Glides in, reveals what hides nearby and leaves the closest foe open.",
    magical_slug: "Lands in a pool of slime and leaves a slick trail; its ultimate heals.",
    monkey_companion: "Snatches a loose item for you, or Staggers the closest foe; quick and cheeky.",
  };
  // Deed unlocks (claude-cat-owl-unlock-spec CO2; the violet-fish VF2 row goes here too): a familiar owned by deed
  // count instead of token. `unlocksUpTo` derives them, so an old save needs no migration and a reload keeps them.
  const familiarDeeds = { cat_owl: { deed: "nightReveal", n: 1, hint: "win a battle by night in which your side reveals a hidden foe" } };
  const familiarWhy = (id) => FAMILIAR_WHY[id] || null;

  function hash(str) {
    let h = 2166136261;
    for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // Bonds B1 (claude-bonds-spec 1.1, R-20261122-11): the bond ledger, looked up when used (bonds/ledger.js loads before this
  // file: web/script-manifest.json). Absent, account.bonds stays a plain object.
  const treeRules = typeof module === "object" && module.exports ? () => require("./skill-trees.js") : () => self.ConceptCombatSkillTrees, SkillTrees = () => treeRules() || null;   // ST3: the general trees grow where the account is paid; asked for late, since they load after this file
  const BondLedger = () => (typeof module === "object" && module.exports ? require("../bonds/ledger.js") : (typeof self !== "undefined" ? self.ConceptCombatBondLedger : null)) || null;
  const Lore = () => (typeof module === "object" && module.exports ? require("../lore/lore.js") : (typeof self !== "undefined" ? self.ConceptCombatLore : null)) || null;   // the lore page's entries (TL1); lore/lore.js loads before this file
  // Investigate I5a (claude-investigate-spec 12.3): the casebook, looked up when used (account/casebook.js loads before this file).
  const Casebook = () => (typeof module === "object" && module.exports ? require("./casebook.js") : (typeof self !== "undefined" ? self.ConceptCombatCasebook : null)) || null;
  const BankRules = () => (typeof module === "object" && module.exports ? require("./bank.js") : (typeof self !== "undefined" ? self.ConceptCombatBank : null)) || null;   // Seed Bank SB1
  // Sunken ruins R1 (claude-sunken-ruins-spec 4.1): the dive's record, normalised by dive/dive.js, looked up when used.
  const DiveRules = () => (typeof module === "object" && module.exports ? require("../dive/dive.js") : (typeof self !== "undefined" ? self.ConceptCombatDive : null)) || null;
  // Story door ST1 (claude-malaman-story-spec): the campaigns' bookmarks, normalised by story/story.js.
  const StoryRules = () => (typeof module === "object" && module.exports ? require("../story/story.js") : (typeof self !== "undefined" ? self.ConceptCombatStory : null)) || null;
  function createAccount({ name = "Warden", unlockOrder = "benefit", seed = 0, created = null, choose = false } = {}) {
    let order = benefitOrder.map((b) => b.id);
    if (unlockOrder === "random") order = [...order.filter((id) => !benefitOrder.find((b) => b.id === id)?.starter).sort((a, b) => hash(`${seed}:${a}`) - hash(`${seed}:${b}`)), ...order.filter((id) => benefitOrder.find((b) => b.id === id)?.starter)];   // a starter has no level slot: it stays last, outside the shuffle (Raven K2)
const account = { version: VERSION, name, created, record: CourtRecord.normalize(), xp: 0, level: 1, unlockOrder, order, unlocked: [], tandems: {}, battles: 0, wins: 0, history: [], foughtBeside: [], talkedDown: [], studiedOpponents: [], pipNotebookGiven: false, forms: [], perks: {}, perkPoints: 0, perkStack: [], titles: [], perkLog: [], discoveries: 0, beadSwallows: {}, stakeEscrow: null, beastSummons: [], pendingDogs: [], sasquatch: null, ownedNodes: [], affinityChits: 0, namedMerges: {}, mergeLedger: [], tutorCycle: { cycle: -1, drills: 0, paid: 0 }, fame: 0, fameXp: 0, fameBy: {}, fameSeen: {}, fameIntro: false, buskCycle: { cycle: -1, busked: 0 }, marks: [], nodeStyles: {}, rewriteLog: [], schoolKeys: [], deaths: [], graduations: [], teachRights: [], declines: {}, gaps: [], rematch: {}, stillSeals: 0, sealed: null, stars: [], heirloom: null, gatelessCount: 0, doses: [], burn: 0, dopedBouts: [], headlineOwned: false, inspiration: 0, sagas: { active: null, past: [] } , tolls: [], debts: [], parts: { common: 0, uncommon: 0, rare: 0 }, orgonite: 0, feathers: 0, vessels: { shard: 0, bead: 0, orb: 0 }, pens: [], market: null, deeds: {}, deedMemory: {}, contracts: { pacts: {}, active: null, blacklist: {}, standing: {}, log: [] } , seenSystems: {}, fruitStudyNotes: { plant: {}, structure: {} }, bonds: {}, refinements: { hospitality: { tech: 0, ult: 0, capstone: false, unlocked: false } }, vesper: { chapters: { invitation: null, revue: null, lastName: null }, parleyLost: false } };   // W6.1: Workshop wallet + tree   // Observe teaches O3: first-look system notes, one per kind   // Perfect Recall S6c: Locusfruit study notes by type   // vessel economy: kiln/stall ledgers (market normalizes on read)   // Vesper Vale arrival (muse-vesper-arrival-spec MK1): three-chapter hook records; the ledger is never loot, only records are written
    account.stakesLedger = []; account.stakeCooldowns = {}; account.justWon = {};   // W1.5: ante ledger + cooldowns, beside the account core
    account.relicGrants = [];   // Investor IV6: relics given once (investor/ledger.js gift)
    account.sageDream = { battles: 0, pvWins: 0 };   // W5.3: the Sage's dream ladder persists across demonstrations
    account.lore = Lore() ? Lore().normalize() : { unlocked: [], read: [] };   // TL1: what of the lore page is unlocked and read
    account.cases = Casebook() ? Casebook().normalize() : { open: {}, closed: [], convicted: {} };   // Investigate I5a: open cases against enemy classes (account/casebook.js)
    account.dive = DiveRules() ? DiveRules().normalize() : { read: {}, taken: {}, dives: 0, band: 1, opened: [1] };   // Sunken ruins R1: the Pond dive's record (dive/dive.js)
    { const ST = StoryRules(); if (ST) account.story = ST.normalize(); }   // Story door ST1: every campaign at its first scene
    account.fence = normalizeFence(null);   // Green Fence F0: lore-only hidden game state
    account.crewRepWhy = {};   // CS5: last personal standing change on each Independent's wall card
    account.exiles = {}; account.crewRep = {};   // Exile T0a: housed exiles by id, and the per-subfaction standing (empty until T1 moves it)
    { const BK = BankRules(); if (BK) account.bank = BK.normalizeBank(); }   // Seed Bank SB1 (merge fix 1.3.587): a new account starts with the empty bank deserialize gives, so a save round-trips
    account.soulSeed = Math.floor(hash(`${name}:${created || ""}:${seed}:${Math.random()}`) * 0xffffffff) + 1;   // Item Souls IS0: persisted roll seed
    account.souls = normalizeSouls();
    account.allies = { list: {} };   // AL1 (R-20261217-33): permanent-ally list keyed by canonical character id
    account.allyship = {};   // Allyship AS1: story bars by the same ids; a character's first scene opens the record, never recruitment
    account.gotAway = {};   // TM3: foes lifted out of a battle alive
    account.campCalls = [];   // Allyship AS2: steps crossed and not yet talked over at camp, oldest first
    if (choose || rules.familiarTokens) account.familiars = { tokens: tokensEarnedAt(1), picks: [], lastPick: null, done: false };   // a new account chooses its first familiar (S2 draws the scene)
    if (choose) account.familiarLoadout = { ids: null };   // S5: a new account is the only capped one (ids null = not chosen yet: the first 3 owned)
    return { ...account, unlocked: unlocksUpTo(account, 1) };
  }

  const levelFor = (xp) => 1 + Math.floor(xp / rules.xpPerLevel);
  const tokensEarnedAt = (level) => rules.tokenLevels.filter((l) => l <= level).length;
  function unlocksUpTo(account, level) {
    // Token model: what you picked, not where the level falls in `order` (FAMILIARS.md 12.1).
    // The Raven comes first and always (O3, O8): a starter has no gate, so no pick, token or level can add or remove it.
    const base = account.familiars ? [...account.familiars.picks] : account.order.filter((_, i) => rules.unlockLevels[i] <= level);
    const seat = account.seatPick && account.order.includes(account.seatPick) && !base.includes(account.seatPick) ? [account.seatPick] : [];
    const earned = Object.entries(familiarDeeds).filter(([, d]) => (account.deeds?.[d.deed] || 0) >= d.n).map(([id]) => id);
    return ["raven", ...[...base, ...seat].filter((id) => id !== "raven"), ...tandemsPassed(account).filter((id) => id !== "raven" && !base.includes(id) && !seat.includes(id)),
      ...earned.filter((id) => id !== "raven" && !base.includes(id) && !seat.includes(id))];
  }
  // Tandem T2c (muse-tandem-spirit-spec section 3; R-20261115-03, R-20261115-15, R-20261115-42): one record per tandem, keyed by its
  // summon id. status "none" | "passed" | "failed"; owed = LF the failed Trial still takes at the next battle's start; since = battles
  // finished since the fail (the retry gate); free = the first call after a pass is still unspent; pending = a Trial was begun and has
  // not been settled (summons/tandem-trial.js reads a pending record as a fail: leaving the ordeal is not a refusal). Tandem T4: a passed
  // molting tandem may also carry form (2 or 3, the form it has reached) and clean (won battles it fought unstrained in this form). A passed tandem
  // is in the palace list (`unlocked`) by its record alone, never through `order` or a level. An old save has no `tandems` key: {}.
  const TANDEM_STATUS = ["none", "passed", "failed", "answered"];   // Tandem T5b: answered = gone for good (summons/tandem-answer.js)
  function cleanTandems(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [id, r] of Object.entries(raw)) {
      if (!r || typeof r !== "object") continue;
      const status = TANDEM_STATUS.includes(r.status) ? r.status : "none";
      out[id] = { status, owed: status === "failed" ? Math.max(0, Math.floor(Number(r.owed) || 0)) : 0, since: status === "failed" ? Math.max(0, Math.floor(Number(r.since) || 0)) : 0,
        free: status === "passed" && r.free === true, pending: (status === "none" || status === "failed") && r.pending === true };
      if ((status === "none" || status === "failed") && typeof r.call === "string" && /^[A-Za-z][\w-]{0,40}$/.test(r.call)) out[id].call = r.call;   // Tandem T5a: the summon a call price names
      if (status === "passed") {   // Tandem T4: the form an owned molting tandem has reached (2 or 3) and its clean-battle count toward a mastery molt
        const form = Math.floor(Number(r.form) || 0), clean = Math.floor(Number(r.clean) || 0);
        if (form === 2 || form === 3) out[id].form = form;
        if (clean > 0) out[id].clean = clean;
        if (r.rung === "clean" || r.rung === "perfect") out[id].rung = r.rung;   // Tandem T6: the ladder rung it has earned (practiced when absent)
      }
    }
    return out;
  }
  const tandemsPassed = (account) => Object.entries((account && account.tandems) || {}).filter(([, r]) => r && r.status === "passed").map(([id]) => id);
  function nextUnlock(account) {
    if (account.familiars) { const l = rules.tokenLevels.find((x) => x > (account.level || 1)); return l == null ? null : { token: true, level: l }; }
    const i = account.order.findIndex((id, at) => !account.unlocked.includes(id) && rules.unlockLevels[at] != null);   // a starter has no positional level (the Raven is in `unlocked` already, this keeps a damaged list from naming it next)
    return i < 0 ? null : { id: account.order[i], level: rules.unlockLevels[i] };
  }

  // Win: everything. Loss or draw: a share of the combat XP, but correct answers always pay in full
  // (learning shouldn't be punished for losing), with a small floor.
  const perAnswer = (account) => rules.xpPerCorrectAnswer + rules.perkMenu.quickStudy.per * (account?.perks?.quickStudy || 0);
  function battleXp(result, account = null) {
    const p = account?.perks || {};
    const share = rules.lossShare + rules.perkMenu.goodLoser.per * (p.goodLoser || 0);
    const combat = (result.winner === "player" ? rules.victoryXp : 0) + (result.enemiesDefeated || 0) * rules.xpPerDefeat
      + (result.monstersDefeated || 0) * rules.xpPerMonster;
    const learning = (result.correctAnswers || 0) * perAnswer(account) + (result.pvXp || 0);   // W4.4: kept vows pay XP like answered questions — full value, never loss-shared
    if (result.parted || result.convicted) return Math.round(combat * share) + learning;   // Keep earlier defeats and study, with no loss minimum.
    if (result.winner === "player") return combat + learning;
    return Math.max(rules.minLossXp, Math.round(combat * share) + learning);
  }

  // Levels value (W3.6): titles read off the crossing, one perk point per level gained.
  function titlesBetween(account, before, level) {
    const have = new Set((account.titles || []).map((t) => t.name));
    return rules.titles.filter((t) => t.level > before && t.level <= level && !have.has(t.name));
  }
  // opts.xpMul: passive XP bonus from equipment (loot.js passes it in).
  function awardBattle(account, result, opts = {}) {
    const xp = Math.round(battleXp(result, account) * (opts.xpMul ?? 1));
    const before = account.level, totalXp = account.xp + xp, level = levelFor(totalXp);
    const unlockedNow = unlocksUpTo(account, level).filter((id) => !account.unlocked.includes(id));
    const newTitles = titlesBetween(account, before, level), gained = level - before;
    const muse = Math.max(0, gained) * rules.perkMenu.musedUpon.per * (account.perks?.musedUpon || 0);
    const tick = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, v - 1]).filter(([, v]) => v > 0));   // W1.5: every finished battle cools stakes down
    const next = {
      ...account, xp: totalXp, level, unlocked: [...account.unlocked, ...unlockedNow],
      ...(account.familiars ? { familiars: { ...account.familiars, tokens: account.familiars.tokens + Math.max(0, tokensEarnedAt(level) - tokensEarnedAt(before)) } } : {}),
      stakeCooldowns: tick(account.stakeCooldowns), justWon: tick(account.justWon),
      perkPoints: (account.perkPoints || 0) + Math.max(0, gained), titles: [...(account.titles || []), ...newTitles],
      inspiration: (account.inspiration || 0) + muse,
      battles: account.battles + 1, wins: account.wins + (result.winner === "player" ? 1 : 0),
      history: [...account.history, { mode: result.mode || null, winner: result.winner, ...(result.parted ? { parted: true } : {}), xp, round: result.round ?? null, scenario: result.scenario ?? null, arena: result.arena ?? null, ...(result.random ? { random: true } : {}) }].slice(-50),
      foughtBeside: [...new Set([...(account.foughtBeside || []), ...(result.foughtBeside || [])])],
    };
    // Skill trees ST3: the same XP, once, to the tree that earned it: right answers to Mind, the rest of the battle to Combat.
    const learned = Math.min(xp, Math.round((result.correctAnswers || 0) * perAnswer(account) * (opts.xpMul ?? 1)));
    if (SkillTrees()) next.trees = SkillTrees().grow(next, { combat: xp - learned, mind: learned }).trees;
    if (BondLedger()) next.bonds = BondLedger().noteBattle(next, result.foughtBeside).bonds || next.bonds;   // Bonds B1: fought beside a character you have met is one `battle` memory, once (spec 1.2)
    const bondSettle = BondLedger() && BondLedger().settlePromises ? BondLedger().settlePromises(next, result) : null;   // Bonds B2a: every promise made before this battle is checked by its result (spec 1.4)
    if (bondSettle) next.bonds = bondSettle.account.bonds || next.bonds;
    next.allyship = besideAllyship(next.allyship, result.foughtBeside);   // Allyship AS1: a battle fought beside someone whose story has begun
    const lines = [`+${xp} XP`];
    if (level > before) lines.push(`Level ${level}!`);
    if (gained > 0) lines.push(`+${gained} account point${gained === 1 ? "" : "s"}`);
    if (muse > 0) lines.push(`+${muse} Inspiration`);
    for (const t of newTitles) lines.push(`Title earned: ${t.name}.`);
    if (before < rules.neonWardenLevel && level >= rules.neonWardenLevel) lines.push(`New look unlocked: Purple Neon Warden.`);
    for (const id of unlockedNow) lines.push(`New familiar: ${id}`);
    const gotTokens = next.familiars ? next.familiars.tokens - account.familiars.tokens : 0;
    if (gotTokens > 0) lines.push(`+${gotTokens} familiar token${gotTokens === 1 ? "" : "s"}`);
    const n = nextUnlock(next);
    if (n) lines.push(n.token ? `Next familiar token at level ${n.level}` : `Next familiar at level ${n.level}`);
    if (bondSettle) lines.push(...bondSettle.lines);   // Bonds B2a: his word on the promise, in the battle's result lines
    // PD2 (cursor-familiar-art-wave-spec, R-20261201-55): a pet-recruited Pariah Dog still on the player's side at the
    // end of a completed real battle earns one pending record, keyed by the battle receipt and the original wild id,
    // so reprocessing the same result adds no second dog. Win or loss qualifies; practice and an unfinished battle
    // do not. The ui names only survivors (present, above 0 LF, not escaped or captured); naming is namePendingDog.
    if (!result.practice && (result.winner === "player" || result.winner === "enemy") && result.receiptId && Array.isArray(result.petDogs)) {
      const pending = [...(next.pendingDogs || [])], known = new Set([...pending.map((d) => d.key), ...(next.beastSummons || []).map((b) => b.key)]);
      for (const d of result.petDogs) {
        if (!d || typeof d.wildId !== "string" || !d.wildId) continue;
        const key = `pariah:${result.receiptId}:${d.wildId}`;
        if (known.has(key)) continue;
        known.add(key); pending.push({ key, wildId: d.wildId });
        lines.push("The Pariah Dog that came over to you survived: name it in the Field Kit, or leave it for later.");
      }
      next.pendingDogs = pending;
    }
    return { account: next, xp, levelsGained: gained, unlocked: unlockedNow, lines };
  }

  // PD2: name a pending Pariah Dog. The name is trimmed plain data (1-24 characters), stored as given and escaped
  // wherever it is shown. Naming moves the record into the learned-beast list with its own source marker, separate
  // from bead records; Later is simply not calling this, and the pending record keeps.
  const pendingDogsOf = (account) => (Array.isArray(account?.pendingDogs) ? account.pendingDogs : []).slice();
  // PD2: the survivors of a finished battle, read off the battle state. The ui passes exactly this list in the
  // result; a dog that fell, escaped, fled, left or was captured is not in it.
  const petDogsFrom = (state) => Object.values(state?.actors || {}).filter((u) => u.petBond && u.side === "player" && !u.defeated && (u.lf || 0) > 0 && !u.escaped && !u.fled && !u.leaveReason && !u.captured).map((u) => ({ wildId: u.petBond.wildId })).filter((d) => typeof d.wildId === "string" && !!d.wildId);
  function namePendingDog(account, key, rawName) {
    const pending = pendingDogsOf(account), dog = pending.find((d) => d.key === key);
    if (!dog) return { ok: false, error: "That dog is not waiting for a name." };
    const name = String(rawName ?? "").trim();
    if (!name || name.length > 24) return { ok: false, error: "Give the dog a name of 1 to 24 characters." };
    const record = { key: dog.key, kind: "wolf", name, maxLF: 24, source: "petBond", breed: "Pariah Dog" };
    return { ok: true, account: { ...account, pendingDogs: pending.filter((d) => d.key !== key), beastSummons: [...(account.beastSummons || []), record] }, record, line: `${name} the Pariah Dog joins your Familiars: call it from the summons menu.` };
  }

  function awardLearning(account, correctAnswers = 0) {
    const xp = Math.max(0, Math.floor(correctAnswers)) * perAnswer(account);
    if (!xp) return { account, xp: 0, levelsGained: 0, unlocked: [], lines: [] };
    const before = account.level, totalXp = account.xp + xp, level = levelFor(totalXp);
    const unlocked = unlocksUpTo(account, level).filter((id) => !account.unlocked.includes(id));
    const newTitles = titlesBetween(account, before, level), gained = level - before;
    const muse = Math.max(0, gained) * rules.perkMenu.musedUpon.per * (account.perks?.musedUpon || 0);
    const next = { ...account, xp: totalXp, level, unlocked: [...account.unlocked, ...unlocked],
      ...(account.familiars ? { familiars: { ...account.familiars, tokens: account.familiars.tokens + Math.max(0, tokensEarnedAt(level) - tokensEarnedAt(before)) } } : {}),
      perkPoints: (account.perkPoints || 0) + Math.max(0, gained), titles: [...(account.titles || []), ...newTitles],
      inspiration: (account.inspiration || 0) + muse };
    if (SkillTrees()) next.trees = SkillTrees().grow(next, { mind: xp }).trees;
    return { account: next, xp, levelsGained: gained, unlocked, lines: [`+${xp} learning XP`, ...(SkillTrees()?.gains(account, next) || []), ...(level > before ? [`Level ${level}!`] : []), ...(gained > 0 ? [`+${gained} account point${gained === 1 ? "" : "s"}`] : []), ...(next.familiars && next.familiars.tokens > account.familiars.tokens ? [`+${next.familiars.tokens - account.familiars.tokens} familiar token${next.familiars.tokens - account.familiars.tokens === 1 ? "" : "s"}`] : []), ...(muse > 0 ? [`+${muse} Inspiration`] : []), ...newTitles.map((t) => `Title earned: ${t.name}.`), ...(before < rules.neonWardenLevel && level >= rules.neonWardenLevel ? [`New look unlocked: Purple Neon Warden.`] : []), ...unlocked.map((id) => `New familiar: ${id}`)] };
  }

  // ── Levels value: spend, strip, read (W3.6) ──
  // One perk point per level; spends stack so loss strips LIFO. Titles are history: earned titles stay
  // even when levels fall (rank you can cite). Lost levels re-earn by XP only — no buyback, no XP debt.
  // Only the Skills pane and purchase validation need to enumerate story choices.
  function earlyMantles(account) {
    const M = typeof module === "object" && module.exports ? require("../story/mantle.js") : self.ConceptCombatMantle;
    return M.earlyChoices(account);
  }
  const clearEarlyMantle = (account) => CourtRecord.clearEarlyMantle(account);
  function spendPerk(account, line, when = null, choice = null) {
    const menu = rules.perkMenu[line];
    if (!menu) return { error: "No such perk line." };
    if (menu.requiresLevel && (account.level || 1) < menu.requiresLevel) return { error: `${menu.name} unlocks at level ${menu.requiresLevel}.` };
    const cost = menu.cost || 1;   // dear lines (Widened 20, Soul Choir 50) price in points, not ranks
    if ((account.perkPoints || 0) < cost) return { error: cost > 1 ? `${menu.name} costs ${cost} perk points.` : "No perk points to spend." };
    if ((account.perks?.[line] || 0) >= menu.cap) return { error: `${menu.name} is capped.` };
    if (line === "paragonsSeat") {
      if (!choice || !account.order.includes(choice)) return { error: "Name a summon in your order." };
      if (unlocksUpTo(account, account.level || 1).includes(choice)) return { error: "That summon is already in your palace." };
    }
    const gate = deedGate(account, line);
    if (gate) return { error: `Needs ${gate.need} ${gate.text} (you have ${gate.have}).` };
    if (line === "earlyMantle" && !earlyMantles(account).some((m) => m.id === choice))
      return { error: "Choose a story mantle that is still waiting for its level." };
    const perks = { ...(account.perks || {}), [line]: (account.perks?.[line] || 0) + 1 };
    const entry = { t: when || new Date().toISOString(), kind: "spend", line, ...(choice ? { choice } : {}) };
    const next = { ...account, perks, perkPoints: account.perkPoints - cost, perkStack: [...(account.perkStack || []), line], perkLog: [...(account.perkLog || []), entry] };
    if (line === "groundskeeper") next.affinityChits = (next.affinityChits || 0) + 1;   // granted on buy; spent chits stay spent through strips
    if (line === "paragonsSeat") next.seatPick = choice;
    if (line === "earlyMantle") next.perkChoices = { ...account.perkChoices, earlyMantle: choice };
    next.unlocked = unlocksUpTo(next, next.level || 1);   // the seat grant lands immediately (a no-op for old lines)
    return { account: next };
  }
  function stripLevels(account, n = 1, why = null, when = null) {
    const levels = Math.min(Math.max(0, Math.floor(n) || 0), Math.max(0, (account.level || 1) - 1));
    if (!levels) return { account, stripped: [] };
    let xp = account.xp, points = account.perkPoints || 0, seatPick = account.seatPick;
    const perks = { ...(account.perks || {}) }, stack = [...(account.perkStack || [])], stripped = [];
    for (let i = 0; i < levels; i++) {
      xp = Math.max(0, xp - rules.xpPerLevel);
      if (points > 0) { points--; stripped.push({ kind: "point" }); }
      else if (stack.length) { const line = stack.pop(); perks[line] = Math.max(0, (perks[line] || 0) - 1); stripped.push({ kind: "perk", line });
        if (line === "paragonsSeat" && !perks[line]) seatPick = undefined; }   // AP-01: "perk count 0, pick set" is impossible — the name goes with the last rank
      else stripped.push({ kind: "level" });
    }
    const level = levelFor(xp);
    const entry = { t: when || new Date().toISOString(), kind: "strip", levels, why: why || null, took: stripped };
    // T5 (FAMILIARS.md): an account never ends with more familiars than tokens earned at its level. Unspent tokens go first, then the most
    // recently chosen familiar, last in first out. A seat pick is an early pick paid by a perk point (T5b) and leaves with the perk, not here.
    let familiars = account.familiars;
    if (familiars) {
      let excess = familiars.tokens + familiars.picks.length - tokensEarnedAt(level), tokens = familiars.tokens;
      const picks = [...familiars.picks], lost = Math.min(tokens, Math.max(0, excess));
      tokens -= lost; excess -= lost;
      while (excess > 0 && picks.length) { const id = picks.pop(); stripped.push({ kind: "familiar", id }); entry.took = stripped; excess--; }
      familiars = { ...familiars, tokens, picks, lastPick: familiars.lastPick && picks.includes(familiars.lastPick.id) ? familiars.lastPick : null };
    }
    const retained = perks.earlyMantle ? account : clearEarlyMantle(account);
    const next = { ...retained, xp, level, perks, perkPoints: points, perkStack: stack, seatPick, ...(familiars ? { familiars } : {}),
      unlocked: unlocksUpTo({ ...account, perks, seatPick, familiars }, level), perkLog: [...(account.perkLog || []), entry] };
    return { account: next, stripped };
  }
  // ── Familiar tokens (FAMILIARS.md sections 3, 4, 12.1; S1 = data and migration, no screen) ──
  // A legacy save is migrated once: what the old derivation owned becomes `picks`, the rest of the tokens earned stay unspent.
  function migrateFamiliars(account, level = account.level || 1) {
    const owned = account.order.filter((_, i) => rules.unlockLevels[i] <= level);   // the old derivation, once; a Seat pick is paid by a perk point and stays out of the tokens (T5b)
    const picks = benefitOrder.map((b) => b.id).filter((id) => owned.includes(id));
    return { tokens: Math.max(0, tokensEarnedAt(level) - picks.length), picks, lastPick: null, done: true };
  }
  // A saved block is read defensively: a hand-edited or damaged save must not load as a crash, a negative or text token count, a repeated pick or an id the game does not know.
  function cleanFamiliars(f) {
    const picks = [...new Set(Array.isArray(f.picks) ? f.picks.filter(isFamiliar) : [])];
    const tokens = Number.isFinite(f.tokens) && f.tokens > 0 ? Math.floor(f.tokens) : 0;
    const lp = f.lastPick, lastPick = lp && typeof lp === "object" && picks.includes(lp.id) && Number.isFinite(lp.battles) ? { id: lp.id, battles: lp.battles } : null;
    return { tokens, picks, lastPick, done: f.done !== false };
  }
  // T2 gate, T3 no double buy; the first pick of a new account (done false) may only be a level-1 familiar.
  // Dreams (D1) buy through the same till with dream-worded reasons; the brood mite is bead-caught, never bought.
  function buyFamiliar(account, id) {
    const f = account.familiars;
    if (!f) return { error: "This account does not use familiar tokens." };
    if (id === "enemyDream:broodMite") return { error: "The Brood Mite is taken into a bead, not bought with a token." };
    if (!isFamiliar(id)) return { error: "No such familiar." };
    const dream = dreamKey(id) !== null;
    if (account.unlocked.includes(id) || f.picks.includes(id)) return { error: dream ? "That dream is already yours." : "That familiar is already in your palace." };
    if (f.tokens < 1) return { error: "No familiar token to spend." };
    const gate = gateOf(id);
    if (gate > (account.level || 1)) return { error: `That ${dream ? "dream" : "familiar"} opens at level ${gate}.` };
    if (!f.done && gate > 1) return { error: "Your first familiar is one of the level 1 offer." };
    const familiars = { tokens: f.tokens - 1, picks: [...f.picks, id], lastPick: { id, battles: account.battles }, done: true };
    const next = { ...account, familiars };
    const lo = account.familiarLoadout;   // S5: a chosen loadout with room takes the new familiar, so a new player can call what they bought
    if (lo && Array.isArray(lo.ids) && loadoutCapped(id)) {   // R-20261130-01: an emptied loadout that falls back to the first familiar keeps it; the new one joins it
      const base = lo.ids.length ? lo.ids : loadoutOf(account);
      if (base.length < rules.familiarLoadoutCap) next.familiarLoadout = { ...lo, ids: [...base, id] };
    }
    next.unlocked = unlocksUpTo(next, next.level || 1);
    return { account: next };
  }
  // T4: the latest pick goes back for its token until the next battle is fought.
  function returnLastPick(account) {
    const f = account.familiars, last = f && f.lastPick;
    if (!last) return { error: "Nothing to take back." };
    if (!f.picks.includes(last.id)) return { error: "Nothing to take back." };
    if (account.battles !== last.battles) return { error: "A battle has been fought since that pick." };
    const picks = f.picks.filter((id) => id !== last.id);
    const next = { ...account, familiars: { tokens: f.tokens + 1, picks, lastPick: null, done: picks.length > 0 } };
    const lo = account.familiarLoadout;   // S5: the returned familiar leaves the loadout too
    if (lo && Array.isArray(lo.ids)) next.familiarLoadout = { ...lo, ids: lo.ids.filter((id) => id !== last.id) };
    next.unlocked = unlocksUpTo(next, next.level || 1);
    return { account: next };
  }
  function perkMods(account) {
    const p = account?.perks || {};
    return { maxLFAdd: rules.perkMenu.vitality.per * (p.vitality || 0),   // Red Ink's burn is paid once, as an LF hit at the next battle's start (ui.js), not here too
      maxAPAdd: rules.perkMenu.vigor.per * (p.vigor || 0), maxPFAdd: rules.perkMenu.focus.per * (p.focus || 0),
      widenedPalace: p.widenedPalace || 0, ranks: { ...p } };   // +1 palace summon slot while the Warden stands in a Dream Space (engine.js summonProfile)   // interaction perks S0: every rank rides in, so battle readers (engine parts) read a.perkMods.ranks
  }
  // ── Deeds (interaction perks slice 0; spec claude-interaction-perks-RTB PERKS.md section 1) ──
  // Most deeds count n per rank in account.deeds[id], never spent. Talk Her Down has one dated recruit record for both ranks.
  // Deeds come from the battle record the Notice Board verifies, so a perk is earned by USING the system it improves.
  // Real battles only (the caller skips tests, like the victory ledger); bosses, the Boss Rush and the secret-warrior
  // encounters write none (Decision 6, recommended). Per-foe memory (Mala, 2026-10-30, D11): the first persuaded/sealed
  // deed against a character pays 1, the second 0.5, the third and later 0 (fractions count toward gates; shown floored).
  const DEED_TEXT = {
    storyScenes: "completed story scenes",
    matStands: "rounds ended on your own moss",   // L3p
    persuaded: "foes persuaded", sealed: "foes sealed", storm: "wins in rain or squall", sun: "wins under clear sun or heat",
    nightWins: "wins at night", nightReveal: "foes brought out of hiding by night", mended: "MENDs", salvaged: "SALVAGEs", cooked: "meals cooked", communed: "plants communed", boardJobs: "Board jobs done",
    busks: "busks", hires: "Hall hires", debtsCleared: "debts cleared in full", careSessions: "care sessions on gear", matureLedgers: "ledgers matured", crafted: "vessels fired", labVisits: "operations at the Lab",
    stanceHold3: "3-round stances held", stanceHeavyAnswer: "heavy attacks answered from a stance",
    dryFooting: "won battles with a Dry Footing mend", talkedHerDown: "Talk Her Down completed", floeBreaks: "ice floes broken",
    floeRides: "rounds ridden on ice floes",
    breakwaterCast: "Breakwaters cast in won battles", usedItem: "battle items used",
    wentMasked: "times went masked",   // MSK1: donning any mythic mask records the deed MSKp requires
    "unveiled-mask-horned-path": "Horned Path unveiled", "unveiled-mask-moon-hymn": "Moon Hymn unveiled",
    "unveiled-mask-river-child": "River Child unveiled", "unveiled-mask-painted-muse": "Painted Muse unveiled",
    "unveiled-mask-sun-rebirth": "Sun Rebirth unveiled", "unveiled-mask-azure-regent": "Azure Regent unveiled",
    "unveiled-mask-laughing-oni": "Laughing Oni unveiled", "unveiled-mask-void-bull": "Void Bull unveiled",
    "unveiled-mask-scarlet-oracle": "Scarlet Oracle unveiled", "unveiled-mask-deep-tide": "Deep Tide unveiled",
    "unveiled-mask-spine-herald": "Spine Herald unveiled", "unveiled-mask-ember-rite": "Ember Rite unveiled",
    "unveiled-mask-dragon-maw": "Dragon Maw unveiled", "unveiled-mask-night-sovereign": "Night Sovereign unveiled",
    "unveiled-mask-world-crown": "World Crown unveiled", "unveiled-mask-oracle-empress": "Oracle Empress unveiled" };
  // Single-deed writer for town actions (S1a: busk success, Hall hire buy). Real play only; never spent.
  function noteDeed(account, id, n = 1, { test = false } = {}) {
    if (test || !account || !id || !(n > 0)) return { account, gained: 0 };
    const deeds = { ...(account.deeds || {}) };
    deeds[id] = (deeds[id] || 0) + n;
    const next = { ...account, deeds };
    return { account: SkillTrees()?.growByDeeds(next, { [id]: n }) || next, gained: n };
  }
  function deedsFrom(state) {
    const acts = state?.actors || {}, mine = (id) => acts[id]?.side === "player", log = state?.log || [];
    const boss = Object.values(acts).some((a) => a.boss) || /^(secretWarrior|bossRush)/.test(state?.encounter || "");
    const won = state?.outcome?.winner === "player", weather = state?.weatherState?.id || null, night = state?.time?.phase === "night";
    const foes = Object.values(acts).filter((a) => a.side !== "player");
    const count = (pred) => log.filter(pred).length;
    return { boss,
      studied: studiedIn({ ...state, log: log.filter((e) => e.actor === "player") }).length, imitated: new Set(log.filter((e) => e.kind === "imitate" && e.ok && e.actor === "player").map((e) => e.trait)).size,   // Skill trees ST3: not deeds, but they pay the Mind tree, once for each foe and trait in a battle; your own only, not a companion's
      persuaded: foes.filter((a) => a.persuaded && mine(a.persuaded.with)).map((a) => a.character || a.id),
      sealed: foes.filter((a) => a.status?.sealedBeast && mine(a.status.sealedBeast.by)).map((a) => a.character || a.kind || a.id),
      storm: won && (weather === "rain" || weather === "squall"), sun: won && !night && (weather === "sunny" || weather === "heat"), nightWins: won && night,
      dryFooting: won && (state?.dryFootingLog || []).some((e) => mine(e.actor)),
      mended: count((e) => e.kind === "verb" && e.verb === 10 && mine(e.actor)), salvaged: count((e) => e.kind === "verb" && e.verb === 14 && mine(e.actor)),
      matStands: (state?.matStandsLog || []).filter((e) => mine(e.actor)).length,   // L3p: rounds the player ended on a field of their own
      matureLedgers: count((e) => e.kind === "ledgerMatured" && mine(e.actor)),
      cooked: count((e) => e.kind === "cook" && mine(e.actor)), communed: count((e) => e.kind === "commune" && !e.gift && mine(e.target)),   // Gaia's free battle-start commune (gift) is no deed
      // The Cat-Owl deed (claude-cat-owl-unlock-spec CO2): a won battle that ends by night with a player-side reveal. bySide is the
      // player's when the revealer fights on the player's side (the player, a familiar, a guest, an ally — guests and companions take
      // the summoner's side); targetSide is a foe's when it is not the player's side (bystanders and civilians never reach the record).
      nightReveal: won && night && (state.reveals || []).some((r) => (r.bySide === "player" || r.bySide === "ally") && r.targetSide !== "player" && r.targetSide !== "ally" && r.targetSide !== "bystander" && r.targetSide !== "civilian"),
      stanceHold3: count((e) => e.kind === "deed" && e.deed === "stanceHold3" && mine(e.actor)),
      stanceHeavyAnswer: count((e) => e.kind === "deed" && e.deed === "stanceHeavyAnswer" && mine(e.actor)),
      floeBreaks: count((e) => e.kind === "deed" && e.deed === "floeBreaks" && mine(e.actor)),
      floeRides: count((e) => e.kind === "deed" && e.deed === "floeRides" && mine(e.actor)),
      breakwaterCast: won && count((e) => e.kind === "effect" && /raises Breakwater/.test(e.text || "") && mine(e.actor)) > 0,
      usedItem: (state?.usedItemsLog || []).filter((e) => mine(e.actor)).length,
      wentMasked: count((e) => e.kind === "deed" && e.deed === "wentMasked" && mine(e.actor)),   // MSK1: every don counts for MSKp's requiresDeed
      unveiled: [...new Set(log.filter((e) => e.kind === "deed" && e.deed === "unveilMask" && e.mask && mine(e.target)).map((e) => e.mask))],   // MSK1 D4: one unlock per unveiled mask
      songMasks: [...new Set(log.filter((e) => e.deed === "unveilMask" && e.sings && mine(e.target)).map((e) => e.mask))] };
  }
  function noteDeeds(account, rec, { test = false } = {}) {
    if (!rec || rec.boss || test) return { account, gained: {}, lines: [] };
    const deeds = { ...(account.deeds || {}) }, memory = { ...(account.deedMemory || {}) }, gained = {};
    const add = (id, n) => { if (n > 0) { deeds[id] = (deeds[id] || 0) + n; gained[id] = (gained[id] || 0) + n; } };
    add("matStands", Math.max(0, Math.floor(rec.matStands || 0)));
    // one memory per character across persuade and seal (D11): the key is the foe, not the deed
    for (const id of ["persuaded", "sealed"]) for (const foe of rec[id] || []) { const k = `foe:${foe}`, seen = memory[k] || 0; memory[k] = seen + 1; add(id, seen === 0 ? 1 : seen === 1 ? 0.5 : 0); }
    for (const id of ["storm", "sun", "nightWins", "nightReveal", "dryFooting", "breakwaterCast"]) if (rec[id]) add(id, 1);
    for (const id of ["mended", "salvaged", "cooked", "communed", "boardJobs", "matureLedgers", "stanceHold3", "stanceHeavyAnswer", "floeBreaks", "floeRides", "usedItem", "wentMasked"]) add(id, Math.max(0, Math.floor(rec[id] || 0)));
    // MSK1: the masks a reveal answered stay answered — each newly unveiled mask unlocks its Jinki resonance in the same step
    const masks = { owned: [...(account.masks?.owned || [])], unlocked: { ...(account.masks?.unlocked || {}) } };
    const sang = [];
    for (const id of rec.unveiled || []) { add(`unveiled-${id}`, 1); if (!masks.unlocked[id]) { masks.unlocked[id] = true; if (rec.songMasks?.includes(id)) sang.push(`A foe saw through the ${DEED_TEXT[`unveiled-${id}`].replace(/ unveiled$/, "")}. From your next battle it lends you its song while you wear it.`); } }
    const lines = Object.keys(gained).length ? [`Deeds: ${Object.entries(gained).map(([id, n]) => `+${n} ${DEED_TEXT[id] || id}`).join(", ")}.`] : [];
    lines.push(...sang);
    const talkedDown = [...new Set([...(account.talkedDown || []), ...(rec.persuaded || [])])];   // S3c: they may turn up as allies
    let next = { ...account, deeds, deedMemory: memory, talkedDown, masks };
    next = SkillTrees()?.growByDeeds(next, { ...gained, studied: rec.studied, imitated: rec.imitated }) || next;
    // The Cat-Owl deed (claude-cat-owl-unlock-spec CO2): the unlock is derived, so the count rising refreshes `unlocked`
    // in the same step — the Cat-Owl is owned on the reward screen, not at the next level-up or reload. The reward
    // line fires once, when the count goes from 0.
    if ((next.deeds.nightReveal || 0) > (account.deeds?.nightReveal || 0)) {
      next.unlocked = unlocksUpTo(next, next.level || 1);
      if (!(account.deeds?.nightReveal || 0)) lines.push("Something was watching from the dark. The Cat-Owl takes the night perch in your palace.");
    }
    return { account: next, gained, lines };
  }
  // MSK2 rework 3 (R-20261221-50): Pip gives the Scholar's Notebook once per account on a Bestiary visit
  // after Studying five different opponents or creatures in real battles (test and practice battles never count).
  const PIP_STUDY_NEED = 5;
  function studiedIn(state) {
    const acts = state?.actors || {}, out = new Set();
    for (const e of state?.log || []) {
      if (e?.kind !== "observe" || !e.target) continue;
      const by = acts[e.actor];
      if (e.actor !== "player" && by?.side !== "player") continue;
      const t = acts[e.target];
      if (!t || t.kind === "asset" || t.category === "bystander" || t.side === "player" || t.side === "ally" || t.side === "bystander" || t.side === "civilian" || t.side === "visitors" || t.side === "hero") continue;
      const key = t.dream?.key ? `dream:${t.dream.key}` : t.wild?.kind ? `wild:${t.wild.kind}` : t.beast?.kind ? `beast:${t.beast.kind}` : (t.character || t.id);
      if (key) out.add(String(key));
    }
    return [...out];
  }
  function recordStudied(account, keys = [], { test = false, practice = false } = {}) {
    if (!account || test || practice || !Array.isArray(keys) || !keys.length) return account;
    const prev = Array.isArray(account.studiedOpponents) ? account.studiedOpponents.filter((k) => typeof k === "string" && k) : [];
    const merged = [...new Set([...prev, ...keys.filter((k) => typeof k === "string" && k)])];
    return merged.length === prev.length ? account : { ...account, studiedOpponents: merged };
  }
  function pipStatus(account, Loot = null) {
    const list = Array.isArray(account?.studiedOpponents) ? [...new Set(account.studiedOpponents.filter((k) => typeof k === "string" && k))] : [];
    const owned = !!(Loot && Loot.withBags(account).gear.owned.includes("scholarsNotebook"));
    const claimed = !!account?.pipNotebookGiven || owned;
    const count = list.length;
    return { count, need: PIP_STUDY_NEED, left: Math.max(0, PIP_STUDY_NEED - count), owned, claimed };
  }
  function claimPipNotebook(account, Loot = null) {
    const st = pipStatus(account, Loot);
    if (!Loot || st.claimed || st.left > 0) return { account, granted: false, status: st, line: null };
    const g = Loot.grantCampaignItem(account, "scholarsNotebook");
    if (!g.ok || g.alreadyOwned) return { account, granted: false, status: pipStatus(account, Loot), line: null };
    const next = { ...g.account, pipNotebookGiven: true };
    return { account: next, granted: true, status: pipStatus(next, Loot),
      line: "Pip hands you the Scholar's Notebook: Study notes recorded while worn count double." };
  }
  function deedGate(account, line) {   // null when the next rank's deed is met (or the line has no deed), else { id, need, have, text }
    const menu = rules.perkMenu[line], d = menu?.requiresDeed; if (!d) return null;
    const once = d.id === "talkedHerDown", c = account?.christmas;
    const need = once ? 1 : d.n * ((account?.perks?.[line] || 0) + 1);
    const have = once ? Number(c?.recruited === true && /^\d{4}-\d{2}-\d{2}$/.test(c.recruitedOn)) : Math.floor(account?.deeds?.[d.id] || 0);
    return have >= need ? null : { id: d.id, need, have, text: DEED_TEXT[d.id] || d.id };
  }
  const titlesOf = (account) => (account?.titles || []).map((t) => t.name);

  // ── Emissary memory (2026-10-14; docs/emissary.md) ──
  // The Emissary learns which borrowed kits beat this account. Per class id: { met, won } — battles it wore that kit
  // against you, and how many of those you lost. Like the victory ledger, only a real battle screen writes it.
  function emissaryMet(state) {
    if (!state?.outcome) return [];
    return Object.values(state.actors || {}).filter((a) => a.boss === "emissary" && a.embodied?.classId)
      .map((a) => ({ classId: a.embodied.classId, won: state.outcome.winner === a.side }));
  }
  function recordEmissary(account, met = []) {
    if (!met.length) return { account, lines: [] };
    const memory = { ...(account.emissary || {}) };
    for (const m of met) { const was = memory[m.classId] || { met: 0, won: 0 }; memory[m.classId] = { met: was.met + 1, won: was.won + (m.won ? 1 : 0) }; }
    return { account: { ...account, emissary: memory }, lines: ["The Emissary will remember this."] };
  }

  // ── Tea refinement gateway (muse-tea-refinement-spec T2, TEA-REFINEMENT.md section 3) ──
  // Save-wide legs on account.refinements.hospitality: { tech, ult, capstone, unlocked }. Only a real
  // victory screen writes it (ui.js calls recordTea inside !testBattle(), beside recordEmissary); tests,
  // sims, practice and playgrounds never do. Legs 1-2 (resolved-technique/ult counters) arrive on the
  // battle as state.teaUses, written by Chef slice 2's hooks (T0); until T0 lands that field stays absent
  // and banks zero. The capstone reads state.teaSeals, recorded by riteComplete below (actions-rites.js).
  const TEA_TECH_GOAL = 100, TEA_ULT_GOAL = 25;
  function normalizeFence(saved) {
    const f = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? { ...v } : {});
    return {
      version: 1,
      crossed: !!f.crossed,
      entered: obj(f.entered),
      runs: obj(f.runs),
      mastery: obj(f.mastery),
      boons: obj(f.boons),
      seen: obj(f.seen),
    };
  }
  function normalizeRefinements(r) {
    const h = r && typeof r === "object" && !Array.isArray(r) ? r.hospitality : null;
    const g = h && typeof h === "object" && !Array.isArray(h) ? h : {};
    return { hospitality: { tech: Math.max(0, Math.floor(g.tech) || 0), ult: Math.max(0, Math.floor(g.ult) || 0),
      capstone: g.capstone === true, unlocked: g.unlocked === true } };
  }
  function teaSealsIn(state) {
    if (!state || state.outcome?.winner !== "player") return [];
    return Array.isArray(state.teaSeals) ? state.teaSeals.filter((s) => s && typeof s.sealer === "string") : [];
  }
  // ── Vesper Vale arrival arc (muse-vesper-arrival-spec MK1) ──
  // Three chapters with hook records: the account remembers outcomes; the neutral event (the Allyship door) comes
  // later (pending-hooks pattern). Chapter I The Invitation, Chapter II The Red Revue (opens on I), Chapter III
  // The Last Name (opens on II, resolved by parley; a lost parley can always be re-attempted, R-20261215-02).
  // The ledger is never loot: completion writes records only, never grants. Playable content is MK3's Red Revue;
  // until then the writers below are called by explicit participants (tests, dev).
  const VESPER_CHAPTERS = ["invitation", "revue", "lastName"];
  function normalizeVesper(v) {
    const g = v && typeof v === "object" && !Array.isArray(v) ? v : {};
    const ch = g.chapters && typeof g.chapters === "object" && !Array.isArray(g.chapters) ? g.chapters : {};
    const one = (c) => (c && typeof c === "object" && !Array.isArray(c) && typeof c.outcome === "string"
      ? { outcome: c.outcome, battles: Math.max(0, Math.floor(c.battles) || 0) } : null);
    return { chapters: { invitation: one(ch.invitation), revue: one(ch.revue), lastName: one(ch.lastName) },
      parleyLost: g.parleyLost === true };
  }
  function vesperChaptersOf(account) { return normalizeVesper(account && account.vesper).chapters; }
  function vesperChapterOpen(account, id) {
    const ch = vesperChaptersOf(account);
    if (id === "invitation") return !ch.invitation;
    if (id === "revue") return !!ch.invitation && !ch.revue;
    if (id === "lastName") return !!ch.revue && (!ch.lastName || ch.lastName.outcome === "lost");
    return false;
  }
  function completeVesperChapter(account, id, outcome) {
    const next = { ...(account || {}), vesper: normalizeVesper(account && account.vesper) };
    if (!VESPER_CHAPTERS.includes(id)) return { account: next, ok: false, error: `unknown Vesper chapter ${id}` };
    const ch = next.vesper.chapters;
    if (id === "revue" && !ch.invitation) return { account: next, ok: false, error: "Chapter II opens on the Chapter I record" };
    if (id === "lastName" && !ch.revue) return { account: next, ok: false, error: "Chapter III opens on the Chapter II record" };
    if (ch[id] && (id !== "lastName" || ch[id].outcome !== "lost")) return { account: next, ok: false, error: `Chapter ${id} already played` };
    if (id === "lastName" && outcome !== "won" && outcome !== "lost") return { account: next, ok: false, error: "Chapter III resolves won or lost" };
    next.vesper.chapters[id] = { outcome, battles: Math.max(0, Math.floor(next.battles) || 0) };
    next.vesper.parleyLost = id === "lastName" && outcome === "lost";
    return { account: next, ok: true, lines: [] };
  }  function recordTea(account, state, opts = {}) {
    const base = normalizeRefinements(account.refinements).hospitality;
    const next = { ...(account || {}), refinements: { hospitality: { ...base } } };
    if (!state || state.outcome?.winner !== "player" || opts.practice) return { account: next, lines: [] };
    const uses = state.teaUses && typeof state.teaUses === "object" ? state.teaUses : {};
    const tech = base.tech + Math.max(0, Math.floor(uses.tech) || 0);
    const ult = base.ult + Math.max(0, Math.floor(uses.ult) || 0);
    const seals = teaSealsIn(state);
    const bySealer = {};
    for (const s of seals) {
      if (s.side !== "player" || !(s.steps >= 3)) continue;   // capstone: the player's own full (3-step) rites only
      (bySealer[s.sealer] = bySealer[s.sealer] || []).push(s);
    }
    const capstone = base.capstone || Object.values(bySealer).some((ss) => ss.some((s, i) => i > 0 && s.teaLast === true));
    const unlocked = base.unlocked || (tech >= TEA_TECH_GOAL && ult >= TEA_ULT_GOAL && capstone);
    const battles = next.battles || 0, lines = [];
    const legLine = (kind, n, unit) => `Hospitality refinement: ${kind} leg complete — ${n} ${unit} over ${battles} battles.`;
    if (base.tech < TEA_TECH_GOAL && tech >= TEA_TECH_GOAL) lines.push(legLine("technique", tech, "uses"));
    if (base.ult < TEA_ULT_GOAL && ult >= TEA_ULT_GOAL) lines.push(legLine("ult", ult, "uses"));
    if (!base.capstone && capstone) lines.push(legLine("capstone", seals.filter((s) => s.side === "player" && s.steps >= 3).length, "seals"));
    if (!base.unlocked && unlocked) lines.push("Hospitality refinement unlocked: Tea. Any holder may take the Tea lens.");
    next.refinements = { hospitality: { tech, ult, capstone, unlocked } };
    return { account: next, lines };
  }

  // ── Victory ledger (Mala, 2026-10-12; docs/victory-ledger.md) ──
  // Which classes this account has beaten, kept for the Warden's Contains Multitudes. It starts empty: nothing is
  // backfilled from old battles. Only a real victory screen writes to it (ui.js decides what is real and passes the
  // beaten units in); tests, sims, practice and AI-driven battles never do.
  //   entry per class id: { name, count, first, last, config, primary, secondary, evidence: { mode, encounter, round, seed, how } }
  // config/primary/secondary are the kit the class had when LAST beaten ("Echo": Mala's ruling 2026-10-12).
  // Which units of a finished battle count: fighters of a real class on a side the player beat, who fell, were knocked
  // out, or stood down. Summons, companions, monsters, dream and wild things, and anyone who fled, do not.
  function beatenIn(state, characters = {}) {
    if (state?.outcome?.winner !== "player") return [];
    const stoodDown = new Set(state.outcome.surrendered || []);
    const foeSide = (a) => ["enemy", "posthuman"].includes(a.side) || (state.mode === "melee" && a.side !== "player" && a.side !== "civilian" && a.side !== "bystander");   // melee: every rival crew counts
    return Object.values(state.actors || {}).filter((a) => foeSide(a) && characters[a.character]
      && !a.summon && !a.summonBinding && !a.companion && !a.beast && !a.monster && !a.dream && !a.wild && !a.communed && (!a.escaped || a.persuaded) && !a.notArrived
      && (a.defeated || a.knockedOut || a.persuaded || stoodDown.has(a.id)))
      .map((a) => { const cfg = (characters[a.character].configs || []).find((c) => c.primary === a.primary && c.secondary === a.secondary);
        return { classId: a.character, name: characters[a.character].name || a.name, config: cfg?.id || null, primary: a.primary || null, secondary: a.secondary || null,
          how: a.persuaded || stoodDown.has(a.id) ? "stood down" : a.knockedOut ? "knocked out" : "defeated" }; });
  }
  function recordVictories(account, beaten = [], battle = {}, when = null) {
    const stamp = when || new Date().toISOString(), ledger = { ...(account.victories || {}) }, fresh = [];
    for (const b of beaten) {
      if (!b?.classId) continue;
      const had = ledger[b.classId]; if (!had) fresh.push(b.classId);
      ledger[b.classId] = { name: b.name || had?.name || b.classId, count: (had?.count || 0) + 1, first: had?.first || stamp, last: stamp,
        config: b.config ?? null, primary: b.primary ?? null, secondary: b.secondary ?? null,
        evidence: { mode: battle.mode || null, encounter: battle.encounter || null, round: battle.round ?? null, seed: battle.seed ?? null, how: b.how || "defeated" } };
    }
    const names = [...new Set(beaten.map((b) => b.classId))].filter((id) => fresh.includes(id)).map((id) => ledger[id].name);
    return { account: { ...account, victories: ledger }, fresh, lines: names.length ? [`Victory recorded: ${names.join(", ")}`] : [] };
  }
  // Who got away (claude-titan-slayer-mech-spec TM3; R-20261226-98): a foe lifted out of a real battle alive, so that he can come back. One entry per class:
  // { name, count, first, last, evidence: { mode, encounter, round, seed, receipt } }. Never from a test, practice, a battle played by the computer, or the
  // lesson that brings the Mech itself (its objective names the machine). Nothing reads it back yet; the rival spec will.
  const gotAwayIn = (state) => Object.values(state?.actors || {}).filter((u) => u.side !== "player" && u.escaped && u.leaveReason === "lifted out").map((u) => ({ classId: u.character, name: u.name }));
  function recordGotAway(account, state, { test = false, practice = false } = {}, when = null) {
    const gone = gotAwayIn(state); if (!account || !state?.outcome || !gone.length) return { account, lines: [] };
    const lines = gone.map((g) => `${g.name} got away.`); if (test || practice || state.rules?.scenario?.objective?.machine) return { account, lines };
    const stamp = when || new Date().toISOString(), book = { ...normalizeGotAway(account.gotAway) }, receipt = state.receiptId || null;
    for (const g of gone) { const had = book[g.classId]; if (had && receipt && had.evidence.receipt === receipt) continue;   // the same result settled twice
      book[g.classId] = { name: g.name, count: (had?.count || 0) + 1, first: had?.first || stamp, last: stamp, evidence: { mode: state.mode || null, encounter: state.encounter || null, round: state.round ?? null, seed: state.seed ?? null, receipt } }; }
    return { account: { ...account, gotAway: book }, lines };
  }
  function normalizeGotAway(raw) {
    const out = {}; if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const [id, v] of Object.entries(raw)) if (v && typeof v === "object" && Number.isInteger(v.count) && v.count > 0) out[id] = { name: String(v.name || id), count: v.count, first: v.first || null, last: v.last || null, evidence: v.evidence && typeof v.evidence === "object" ? { ...v.evidence } : {} };
    return out;
  }
  const victoriesOf = (account) => Object.entries(account?.victories || {}).map(([classId, v]) => ({ classId, ...v })).sort((a, b) => (a.name < b.name ? -1 : 1));

  // ── Remembered friends (Mala, 2026-10-19) ── a wild beast you tamed in a real battle (the Sasquatch) may come back to
  // help in a later one. account.wildFriends: { kind: { since, count } }. engine/tamer.js rolls the chance each battle.
  const friendsOf = (account) => Object.keys(account?.wildFriends || {}).sort();
  const friendsMadeIn = (state) => (Array.isArray(state?.friendsMade) ? state.friendsMade.slice() : []);
  function addFriends(account, kinds = [], when = null) {
    if (!kinds.length) return { account, fresh: [] };
    const stamp = when || new Date().toISOString(), had = account?.wildFriends || {}, next = { ...had }, fresh = [];
    for (const k of kinds) { if (!had[k]) fresh.push(k); next[k] = { since: had[k]?.since || stamp, count: (had[k]?.count || 0) + 1 }; }
    return { account: { ...account, wildFriends: next }, fresh };
  }
  // Sasquatch: The Other Mind (claude-sasquatch-other-mind-spec SQ4A): persistent individual identity, migration from wildFriends.sasquatch,
  // and once-per-battle settlement receipt (reusing account/record.js settle's settledBattle === account.battles pattern).
  function normalizeSasquatch(saved, wildFriends = null) {
    const wf = wildFriends?.sasquatch;
    if (!saved && !wf) return null;
    const s = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    const id = typeof s.individualId === "string" && s.individualId ? s.individualId : "sq-1";
    const rel = s.relationship && typeof s.relationship === "object" ? s.relationship : {};
    const tamed = rel.tamed ?? !!wf;
    const loyal = rel.loyal ?? !!wf;
    const since = rel.since ?? wf?.since ?? null;
    const tamedCount = Number.isInteger(rel.tamedCount) ? rel.tamedCount : (wf?.count || 0);
    const cog = s.cognition && typeof s.cognition === "object" ? s.cognition : {};
    const hist = s.encounterHistory && typeof s.encounterHistory === "object" ? s.encounterHistory : {};
    return {
      version: 1,
      individualId: id,
      discovered: s.discovered ?? (!!wf || Number.isInteger(s.settledBattle)),
      relationship: { tamed: !!tamed, loyal: !!loyal, since, tamedCount },
      encounterHistory: { seen: hist.seen || (wf?.count || 0), lastBattle: hist.lastBattle ?? null },
      cognition: { techniqueMemory: Array.isArray(cog.techniqueMemory) ? cog.techniqueMemory.slice() : [] },
      settledBattle: Number.isInteger(s.settledBattle) ? s.settledBattle : null,
    };
  }
  // His bead (Mala, R-20261225-68): there is one of him, so one bead opened at the Camp brings him home for good. The same saved record a
  // tamer's win writes: tamed and loyal, and a remembered friend. A bead opened, or one swallowed before the ruling, both end here.
  const sasquatchHome = (account) => !!normalizeSasquatch(account?.sasquatch, account?.wildFriends)?.relationship.tamed;
  function bringSasquatchHome(account, when = null) {
    if (sasquatchHome(account)) return account;
    const met = addFriends(account, ["sasquatch"], when).account, cur = normalizeSasquatch(account?.sasquatch, met.wildFriends);
    return { ...met, sasquatch: { ...cur, discovered: true, relationship: { tamed: true, loyal: true, since: met.wildFriends.sasquatch.since, tamedCount: cur.relationship.tamedCount || 1 } } };
  }
  function openSasquatchBead(account, when = null) {
    const beads = account?.beads || [], i = beads.findIndex((b) => b?.kind === "sasquatch");
    if (i < 0) return { ok: false, account, error: "You hold no Sasquatch bead." };
    if (sasquatchHome(account)) return { ok: false, account, error: "He is home already. Keep the bead." };
    return { ok: true, account: bringSasquatchHome({ ...account, beads: beads.filter((_, k) => k !== i) }, when), line: "The bead opens. The Sasquatch steps out, looks around, and stays." };
  }
  function settleSasquatch(account, state, { test = false, practice = false, autoplay = false, when = null } = {}) {
    if (test || practice || autoplay || !state?.outcome) return { account, lines: [] };
    const wildSq = (state.wild || []).find((m) => m.kind === "sasquatch" && m.individualId);
    const friendSq = Object.values(state.actors || {}).find((a) => a.beast?.kind === "sasquatch" && a.individualId);
    const tamedNow = (state.friendsMade || []).includes("sasquatch") && (!!wildSq || !!state.sasquatchId);
    if (!wildSq && !friendSq && !tamedNow) return { account, lines: [] };
    const battle = account?.battles || 0;
    const cur = normalizeSasquatch(account?.sasquatch, account?.wildFriends);
    if (cur && cur.settledBattle === battle) return { account, lines: [] };
    const stamp = when || new Date().toISOString();
    const id = cur?.individualId || wildSq?.individualId || friendSq?.individualId || state.sasquatchId || "sq-1";
    const next = {
      version: 1,
      individualId: id,
      discovered: true,
      relationship: {
        tamed: !!(cur?.relationship?.tamed || tamedNow),
        loyal: !!(cur?.relationship?.loyal || tamedNow),
        since: cur?.relationship?.since || (tamedNow ? stamp : null),
        tamedCount: (cur?.relationship?.tamedCount || 0) + (tamedNow ? 1 : 0),
      },
      encounterHistory: {
        seen: (cur?.encounterHistory?.seen || 0) + 1,
        lastBattle: battle,
      },
      cognition: { techniqueMemory: cur?.cognition?.techniqueMemory ? cur.cognition.techniqueMemory.slice() : [] },
      settledBattle: battle,
    };
    return { account: { ...account, sasquatch: next }, lines: [] };
  }

  // ── Orbs kept between battles (docs/brain-chip.md, docs/boss-rush.md) ──
  // A list of orb ids, one entry per orb. A won battle adds what fell; breaking one in a battle spends one entry.
  const orbsOf = (account) => (Array.isArray(account?.orbs) ? account.orbs.slice() : []);
  function addOrbs(account, ids = []) { return ids.length ? { ...account, orbs: [...orbsOf(account), ...ids] } : account; }
  function spendOrb(account, id) { const orbs = orbsOf(account), i = orbs.indexOf(id); if (i < 0) return account; orbs.splice(i, 1); return { ...account, orbs }; }
  // What a finished battle leaves the player: one Brain Chip for each transcended AGI that fell, and only on a win.
  const orbsWonIn = (state) => {
    if (state?.outcome?.winner !== "player") return [];
    const chips = Array(state.brainChips || 0).fill("brainChip");
    const extra = (state.outcome.orbs || []).filter((id) => id !== "brainChip");
    return [...chips, ...extra];
  };

  // ── Familiar loadout (S5; FAMILIARS.md section 5 and test 9; R-20261103-22) ──
  // The cap counts only the token familiars (familiarGates, fifteen since FW1). The Raven (always with the player, O3), dreams, passed
  // tandems and captured familiars (T6) pass through uncapped. `ids` null = never chosen: the first 3 owned, in palace order.
  // An emptied loadout brings the first owned familiar (test 9). A save without `familiarLoadout` is not capped at all.
  const loadoutCapped = (id) => Object.prototype.hasOwnProperty.call(familiarGates, id);
  function loadoutOf(account) {
    const lo = account && account.familiarLoadout;
    if (!lo || typeof lo !== "object") return null;
    const owned = (account.unlocked || []).filter(loadoutCapped);
    const chosen = Array.isArray(lo.ids) ? owned.filter((id) => lo.ids.includes(id)).slice(0, rules.familiarLoadoutCap) : owned.slice(0, rules.familiarLoadoutCap);
    return chosen.length || !owned.length ? chosen : owned.slice(0, 1);
  }
  function unlockedSummons(account) {
    const list = (account.unlocked || []).slice(), loadout = loadoutOf(account);
    return loadout ? list.filter((id) => !loadoutCapped(id) || loadout.includes(id)) : list;
  }
  // Put a familiar in or out of the loadout. Refuses a save that is not capped, a familiar not owned or not counted, and a fourth.
  function setLoadout(account, id, on) {
    if (!account || !account.familiarLoadout) return { error: "This save brings every familiar it has met." };
    if (!loadoutCapped(id) || !(account.unlocked || []).includes(id)) return { error: "Only a familiar you have met can join your loadout." };
    const now = loadoutOf(account), has = now.includes(id), lo = account.familiarLoadout;
    const kept = Array.isArray(lo.ids) ? lo.ids.filter((x) => (account.unlocked || []).includes(x) && loadoutCapped(x)) : now;
    const explicit = kept.length ? kept : now;   // R-20261130-01: from an emptied loadout the fallback familiar stays in, never silently dropped
    if (on && has) return { account };
    if (on && explicit.length >= rules.familiarLoadoutCap) return { error: `Your loadout holds ${rules.familiarLoadoutCap}. Take one out first.` };
    const ids = on ? [...explicit, id] : explicit.filter((x) => x !== id);
    return { account: { ...account, familiarLoadout: { ...lo, ids } } };
  }
  // ── Permanent form unlocks (Visitors P2, docs/visitors-p2.md) ──
  // Escaping the ship unlocks the Symbiote; every later battle carries one break. Earned, so it
  // persists from the file (orbs precedent); tolerant of older files that predate the field.
  // Secret fights beaten, by encounter id. The button on the front page greys out once the current one is here (Mala, 2026-10-29).
  const secretsOf = (account) => (Array.isArray(account?.secrets) ? account.secrets.slice() : []);
  function addSecret(account, id) { return !id || secretsOf(account).includes(id) ? account : { ...account, secrets: [...secretsOf(account), id] }; }
  const formsOf = (account) => (Array.isArray(account?.forms) ? account.forms.slice() : []);
  function addForms(account, ids = []) { const have = new Set(formsOf(account)); const fresh = ids.filter((id) => !have.has(id)); return fresh.length ? { ...account, forms: [...formsOf(account), ...fresh] } : account; }

  // ── Learned forms (Mala, 2026-10-17; docs/learned-forms.md): beating an Omega threat teaches THAT character its form
  // forever. { characterKey: [formId] }. Tolerant of older files without the field.
  const learnedFormsOf = (account, character) => (account?.learnedForms?.[character] || []).slice();
  function learnForms(account, character, ids = []) {
    const have = new Set(learnedFormsOf(account, character)), fresh = ids.filter((id) => id && !have.has(id));
    return fresh.length ? { ...account, learnedForms: { ...(account.learnedForms || {}), [character]: [...have, ...fresh] } } : account;
  }
  // Beaten, for a reward that pays for beating someone. Whoever came to terms left the field alive (R-20261122-79): never beaten.
  const beaten = (u) => !!u?.defeated && !u.persuaded;
  // The forms a finished battle teaches the player's character: one for each Omega threat that fell, on a win.
  function formsTaughtIn(state, teach = {}, orbs = {}) {
    if (state?.outcome?.winner !== "player") return [];
    const out = [];
    for (const u of Object.values(state.actors || {})) if (beaten(u) && u.side !== "player") {
      const orb = teach[u.boss] || teach[u.character]; const formId = orb && orbs[orb]?.formId;
      if (formId && !out.includes(formId)) out.push(formId);
    }
    return out;
  }

  // Paladin re-spec (2026-10-31): the old Paladin pair (interposition + strategic_commitment) is now Solfeggio + Strategic Commitment. Any saved loadout, character or
  // victory entry that still names the old pair is re-slotted by this one function (the account's victory ledger, ui.js's saved characters, the campaign loadout use it or its twin).
  const migratePaladinPair = (c) => (c && c.primary === "interposition" && c.secondary === "strategic_commitment" ? { ...c, primary: "solfeggio" } : c);
  function settleCourt(account, state, options) {
    const out = CourtRecord.settle(account, state, { stripLevels, unlocksUpTo, perkMenu: rules.perkMenu }, options);
    // Bonds B6 (claude-bonds-spec 1.4, 1.9): a bond asked to vouch at the player's trial is a `hearing` memory, spoken or declined.
    // The same gate as the court record (record.js settle): no test, practice or unfinished battle writes one; a lent vouch never does.
    const BL = BondLedger();
    if (!BL || !BL.noteHearing || options?.test || options?.practice || !state?.outcome) return out;
    const heard = BL.noteHearing(out.account, state.trialLedger || []);
    return heard.lines.length ? { ...out, account: heard.account, lines: [...out.lines, ...heard.lines] } : out;
  }

  function allyId(id) {
    return typeof id === "string" && /^[a-z][a-zA-Z0-9_]*$/.test(id)
      && id !== "prototype" && !Object.prototype.hasOwnProperty.call(Object.prototype, id);
  }
  // Date.parse can roll a bad day into the next month. Compare the written day
  // at UTC midnight, independent of the supplied time zone.
  function allyDate(value) {
    const day = typeof value === "string" && /^(\d{4}-\d\d-\d\d)(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/.exec(value);
    if (!day || !Number.isFinite(Date.parse(value))) return null;
    return new Date(day[1] + "T00:00:00Z").toISOString().slice(0, 10) === day[1] ? value : null;
  }
  function normalizeAllies(raw) {
    const bag = raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw.list && typeof raw.list === "object" && !Array.isArray(raw.list) ? raw.list : (!("list" in raw) ? raw : {}))
      : {};
    const list = {};
    for (const [id, rec] of Object.entries(bag)) {
      if (!allyId(id) || !rec || typeof rec !== "object") continue;
      const since = allyDate(rec.since);
      if (!since) continue;
      list[id] = {
        id,
        source: typeof rec.source === "string" && rec.source ? rec.source : "story",
        firstOutcome: rec.firstOutcome == null ? null : rec.firstOutcome,
        since
      };
    }
    return { list };
  }
  function grantAlly(account, id, opts = {}) {
    if (!account || typeof account !== "object") return { account, granted: false, error: "No account." };
    if (opts.test || opts.practice || opts.preview || opts.autoplay) {
      return { account, granted: false, error: "No ownership grant in tests, previews or autoplay." };
    }
    if (!allyId(id)) {
      return { account, granted: false, error: "Need a canonical character id." };
    }
    if (opts.source != null && (typeof opts.source !== "string" || !opts.source.trim())) {
      return { account, granted: false, error: "Need a source." };
    }
    const since = opts.when == null || opts.when === "" ? new Date().toISOString() : allyDate(opts.when);
    if (!since) return { account, granted: false, error: "Need a real date." };
    const allies = normalizeAllies(account.allies);
    const prior = allies.list[id];
    if (prior) {
      return { account: { ...account, allies }, granted: false, error: "Already listed." };
    }
    // Freeze the caller's result in the same representation the save will carry.
    let firstOutcome = null;
    if (opts.outcome != null) {
      try { firstOutcome = JSON.parse(JSON.stringify(opts.outcome)); }
      catch { return { account, granted: false, error: "Need a saveable outcome." }; }
    }
    allies.list[id] = {
      id,
      source: typeof opts.source === "string" && opts.source.trim() ? opts.source.trim() : "story",
      firstOutcome,
      since
    };
    return { account: { ...account, allies }, granted: true };
  }
  // AL2: the Christmas Villain's daughter was talked down before there was a list, and her one dated record stays where it is
  // (christmas/encounter.js). It is entered here once under her own id and day; a listed ally is never entered twice.
  function indexAllies(account) {
    const c = account?.christmas;
    if (c?.recruited !== true || !allyDate(c.recruitedOn) || account.allies?.list?.christmas_daughter) return account;
    return grantAlly(account, "christmas_daughter", { source: "christmas", outcome: "ally", when: c.recruitedOn }).account;
  }
  // Who the setup panel shows beside you. `natural`: the class friendships it has always shown, as { id, ... } rows. With the lock
  // off they all stay and the list adds to them; with it on (rules.allyLock) only Kaipo and the listed allies are left.
  function panelAllies(account, natural, { lock = false, self = null } = {}) {
    const listed = Object.keys(normalizeAllies(account?.allies).list), known = new Map(natural.map((row) => [row.id, row]));
    const ids = lock ? ["kaipo", ...listed] : [...known.keys(), ...listed];
    return [...new Set(ids)].filter((id) => id !== self).map((id) => ({ ...(known.get(id) || { id }), earned: listed.includes(id) }));
  }
  // Allyship AS1 (muse-allyship-spec, R-20261222-68, -80, -87): account.allyship[characterId] =
  // { love, friendship, competition, beside, ending }. `beside` counts the battles paid since the last scene.
  // The Bonds ledger stays the memory underneath; these bars are the story's own score.
  const ALLYSHIP_PATH = { love: "romance", friendship: "ally", competition: "rival" }, ALLYSHIP_BARS = Object.keys(ALLYSHIP_PATH);
  const ALLYSHIP_STEPS = [20, 40, 60, 75];   // chapters open at the first three, the ending at the last
  const ALLYSHIP_BAND = 10;   // percent: the top two bars this close open the hidden ending
  const ALLYSHIP_BESIDE = 5;   // battles that pay between two scenes
  // AS2b, R-20261224-33. The same two paths govern grants, the save and both views at Camp.
  function allyshipAllowsLove(id) { return id !== "arantxa" && id !== "archivist"; }
  function normalizeAllyship(raw) {
    const out = {}, num = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
    for (const [id, r] of Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {})) {
      if (!allyId(id) || !r || typeof r !== "object" || Array.isArray(r)) continue;
      const allowLove = allyshipAllowsLove(id);
      const ending = !allowLove && r.ending === "romance" ? null : r.ending;
      out[id] = { love: allowLove ? num(r.love) : 0, friendship: num(r.friendship), competition: num(r.competition), beside: Math.min(ALLYSHIP_BESIDE, Math.floor(num(r.beside))),
        ending: ending === "hidden" || Object.values(ALLYSHIP_PATH).includes(ending) ? ending : null };
    }
    return out;
  }
  // How many of the four steps the fullest bar has reached.
  function allyshipStep(record) { const top = Math.max(...ALLYSHIP_BARS.map((b) => record?.[b] || 0)); return ALLYSHIP_STEPS.filter((at) => top >= at).length; }
  // The ending: the one already earned, else what the bars say once the last step is reached, else null.
  function allyshipEnding(record) {
    if (record?.ending) return record.ending;
    if (allyshipStep(record) < ALLYSHIP_STEPS.length) return null;
    const [top, next] = ALLYSHIP_BARS.map((b) => [b, record[b] || 0]).sort((a, b) => b[1] - a[1]);
    return (top[1] - next[1]) * 100 <= top[1] * ALLYSHIP_BAND ? "hidden" : ALLYSHIP_PATH[top[0]];
  }
  // One scene choice: two bars, both more than zero. Returns { account, record, crossed: [steps newly reached] }.
  function grantAllyship(account, id, primary, secondary, main = 7, second = 3) {
    if (!allyId(id)) throw new Error("allyship: need a canonical character id");
    if (!ALLYSHIP_BARS.includes(primary) || !ALLYSHIP_BARS.includes(secondary) || primary === secondary) throw new Error(`allyship: a scene fills two different bars (got ${primary} and ${secondary})`);
    if (![main, second].every((n) => Number.isFinite(n) && n > 0)) throw new Error("allyship: both amounts must be numbers above zero");
    // A shared choice still pays both amounts. Keep the allowed slot and put the other path in Love's place.
    if (!allyshipAllowsLove(id)) {
      if (primary === "love") primary = secondary === "friendship" ? "competition" : "friendship";
      else if (secondary === "love") secondary = primary === "friendship" ? "competition" : "friendship";
    }
    const all = normalizeAllyship(account?.allyship), was = all[id] || { love: 0, friendship: 0, competition: 0, beside: 0, ending: null };
    const record = { ...was, [primary]: was[primary] + main, [secondary]: was[secondary] + second, beside: 0 };
    record.ending = allyshipEnding(record);   // kept from here on: later points never change how a story ended
    const crossed = ALLYSHIP_STEPS.slice(allyshipStep(was), allyshipStep(record));
    const allyship = { ...all, [id]: record };
    const campCalls = normalizeCampCalls([...normalizeCampCalls(account?.campCalls, all), ...crossed.map((step) => ({ id, step }))], allyship);
    return { account: { ...account, allyship, campCalls }, record, crossed };
  }
  // Allyship AS2 (R-20261222-72): "<name> would like to speak with you at camp". Every step crossed waits here in the order it was
  // crossed, for as long as it takes. One is shown at a time: the oldest from someone who is at camp (the ally list), so a story that
  // begins before its character joins you cannot hold up the rest.
  function normalizeCampCalls(raw, allyship) {
    const seen = new Set();
    return (Array.isArray(raw) ? raw : []).filter((c) => {
      if (!c || !allyId(c.id) || !ALLYSHIP_STEPS.includes(c.step)) return false;
      // A call earned only by a removed Love score must not take the place of a later, earned call.
      const row = allyship?.[c.id];
      if (!allyshipAllowsLove(c.id) && !(row?.friendship >= c.step || row?.competition >= c.step)) return false;
      const key = `${c.id}:${c.step}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(({ id, step }) => ({ id, step }));
  }
  function campCall(account) { const { list } = normalizeAllies(account?.allies); return normalizeCampCalls(account?.campCalls, account?.allyship).find((c) => Object.hasOwn(list, c.id)) || null; }
  // The scene for the call on show was played: it is taken off, and the next one waiting takes its place.
  function answerCampCall(account) {
    const call = campCall(account); if (!call) return account;
    return { ...account, campCalls: normalizeCampCalls(account.campCalls, account.allyship).filter((c) => c.id !== call.id || c.step !== call.step) };
  }
  // A battle fought together: 1 friendship and 1 competition, only once a story has begun, and never onto a step.
  function besideAllyship(raw, foughtBeside) {
    const all = normalizeAllyship(raw);
    for (const id of new Set(Array.isArray(foughtBeside) ? foughtBeside : [])) {
      const r = Object.hasOwn(all, id) ? all[id] : null; if (!r || r.beside >= ALLYSHIP_BESIDE) continue;
      for (const b of ["friendship", "competition"]) if (!ALLYSHIP_STEPS.some((at) => r[b] < at && r[b] + 1 >= at)) r[b] += 1;
      r.beside += 1;
    }
    return all;
  }
  function serialize(account) { return JSON.stringify(account); }
  // Tri-state save read (loop 1a19dca6b72): a missing key and valid JSON with no save in it (null, 0, false) both
  // read as a new player; only present-but-unparseable bytes are broken. The store's get() cannot tell the last
  // two apart, so the game's load reads through here instead.
  function readSave(bytes) {
    if (bytes == null) return { broken: false, raw: null };
    try { const raw = JSON.parse(bytes); return raw ? { broken: false, raw } : { broken: false, raw: null }; }
    catch { return { broken: true, raw: null }; }
  }
  // Goethe RETURN R-1 (Muse Berry BD, 2026-10-29): saves created before a summon
  // shipped keep their order but gain the new ids at the end, so nothing unlocked
  // is ever lost and new summons still arrive (at the last unlock level).
  function reconcileOrder(saved) {
    const keep = new Set(benefitOrder.map((b) => b.id));
    const starters = new Set(benefitOrder.filter((b) => b.starter).map((b) => b.id));
    const base = (Array.isArray(saved) ? saved : []).filter((id) => keep.has(id));
    for (const b of benefitOrder) if (!base.includes(b.id)) base.push(b.id);
    return [...base.filter((id) => !starters.has(id)), ...base.filter((id) => starters.has(id))];   // starters stay last (outside unlockLevels), so post-Raven saves gain new level-gated summons before them (1.3.577)
  }
  // Fame keys (FAME.md section 1; the same rule as fame.js migrate, which a test pins equal): an old save with fame > 0 and no fameBy had all its
  // Fame from busking, and has seen Fame. `fame` is clamped to 0..8 in the file's reading, never lowered by the cap.
  function fameKeys(a) {
    const level = Math.max(0, Math.min(8, Math.floor(Number(a.fame) || 0))), hadBy = a.fameBy && typeof a.fameBy === "object";
    return { fame: level, fameXp: Math.max(0, Math.floor(Number(a.fameXp) || 0)), fameBy: hadBy ? { ...a.fameBy } : level > 0 ? { busk: level } : {},
      fameSeen: a.fameSeen && typeof a.fameSeen === "object" ? a.fameSeen : {}, fameIntro: typeof a.fameIntro === "boolean" ? a.fameIntro : level > 0 };
  }
  // ── Item Souls & Care Slots (IS0, ITEM_SOULS_AND_SLOTS.md) ──
  const SOUL_RULES = { threshold: 150, weightVersion: 1, cutoffs: [[0.70, 1], [0.90, 2], [0.98, 3], [1.0, 4]] };
  const careScoreOf = (r) => (r ? (r.battles || 0) + (r.repairs || 0) + 2 * (r.cherishes || 0) + (r.dupMends || 0) : 0);
  const legacySoulSeed = (a) => Math.floor(hash(`${a?.name || "Warden"}:${a?.xp || 0}:${a?.battles || 0}:${a?.seeds || 0}`) * 0xffffffff) + 1;
  function slotCountForDraw(u) {
    const x = Number.isFinite(u) ? Math.min(0.999999999, Math.max(0, u)) : 0;
    for (const [cutoff, count] of SOUL_RULES.cutoffs) if (x < cutoff) return count;
    return 4;
  }
  function slotDraw(soulSeed, itemId, weightVersion = SOUL_RULES.weightVersion) {
    let h = 2166136261;
    const s = `${soulSeed}:${itemId}:is0:v${weightVersion}`;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function normalizeSouls(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const items = {};
    if (src.items && typeof src.items === "object" && !Array.isArray(src.items)) {
      for (const [id, rec] of Object.entries(src.items)) {
        if (!rec || typeof rec !== "object") continue;
        const slots = Number.isInteger(rec.slots) && rec.slots >= 1 && rec.slots <= 4 ? rec.slots : null;
        items[id] = { slots, weightVersion: Number.isInteger(rec.weightVersion) ? rec.weightVersion : (slots ? SOUL_RULES.weightVersion : null),
          stripped: !!rec.stripped, inserted: Array.isArray(rec.inserted) ? rec.inserted.filter((x) => typeof x === "string") : [] };
      }
    }
    const loose = src.loose && typeof src.loose === "object" && !Array.isArray(src.loose) ? { ...src.loose } : {};
    const nextId = Number.isInteger(src.nextId) && src.nextId >= 1 ? src.nextId : 1;
    return { weightVersion: SOUL_RULES.weightVersion, items, loose, nextId };
  }
  function ensureItemSlotRoll(account, id) {
    if (!id || careScoreOf(account?.gear?.care?.[id]) < SOUL_RULES.threshold) return account;
    const souls = normalizeSouls(account.souls), cur = souls.items[id];
    if (cur?.slots >= 1) return account;   // already rolled: never reroll
    const soulSeed = account.soulSeed != null ? (Number(account.soulSeed) >>> 0) : legacySoulSeed(account);
    const slots = slotCountForDraw(slotDraw(soulSeed, id, SOUL_RULES.weightVersion));
    return { ...account, soulSeed, souls: { ...souls, items: { ...souls.items, [id]: { slots, weightVersion: SOUL_RULES.weightVersion, stripped: !!cur?.stripped, inserted: [...(cur?.inserted || [])] } } } };
  }
  function migrateAccountSouls(account) {
    let out = { ...account, soulSeed: account.soulSeed != null ? (Number(account.soulSeed) >>> 0) : legacySoulSeed(account), souls: normalizeSouls(account.souls) };
    const owned = Array.isArray(out.gear?.owned) ? out.gear.owned : [];
    for (const id of owned) out = ensureItemSlotRoll(out, id);
    return out;
  }

  function deserialize(json) {
    const a = typeof json === "string" ? JSON.parse(json) : json;
    if (!a || a.version !== VERSION) throw new Error(`account version ${a && a.version} is not supported (expected ${VERSION})`);
    const order = reconcileOrder(a.order);
    // A save with a `familiars` block keeps its picks (the derivation reads them, so a lowered level cannot shrink the palace); a legacy save
    // gets its block once, and only when the token model is on (rules.familiarTokens). Otherwise nothing here changes.
    const tandems = cleanTandems(a.tandems);   // Tandem T2c: an old save has none
    const legacy = { order, perks: a.perks || {}, seatPick: a.seatPick, tandems };
    const familiars = a.familiars && typeof a.familiars === "object" ? cleanFamiliars(a.familiars)
      : rules.familiarTokens ? migrateFamiliars(legacy, levelFor(a.xp)) : null;
    const d = { ...a, ...(a.familiarLoadout && typeof a.familiarLoadout === "object" ? { familiarLoadout: { ids: Array.isArray(a.familiarLoadout.ids) ? [...new Set(a.familiarLoadout.ids.filter(loadoutCapped))] : null } } : {}), order, tandems, level: levelFor(a.xp), unlocked: unlocksUpTo({ ...legacy, ...(familiars ? { familiars } : {}) }, levelFor(a.xp)), ...(familiars ? { familiars } : {}), foughtBeside: Array.isArray(a.foughtBeside) ? a.foughtBeside : [], talkedDown: Array.isArray(a.talkedDown) ? a.talkedDown.filter((id) => typeof id === "string") : [], studiedOpponents: Array.isArray(a.studiedOpponents) ? [...new Set(a.studiedOpponents.filter((id) => typeof id === "string" && id))] : [], pipNotebookGiven: !!a.pipNotebookGiven, forms: formsOf(a),
      record: CourtRecord.normalize(a.record), perks: a.perks || {}, perkPoints: a.perkPoints || 0, perkStack: Array.isArray(a.perkStack) ? a.perkStack : [], titles: Array.isArray(a.titles) ? a.titles : [], perkLog: Array.isArray(a.perkLog) ? a.perkLog : [],
stakesLedger: Array.isArray(a.stakesLedger) ? a.stakesLedger : [], stakeCooldowns: a.stakeCooldowns || {}, justWon: a.justWon || {}, discoveries: a.discoveries || 0, beadSwallows: a.beadSwallows && typeof a.beadSwallows === "object" ? a.beadSwallows : {}, stakeEscrow: a.stakeEscrow && Array.isArray(a.stakeEscrow.vessels) ? a.stakeEscrow : null, beastSummons: Array.isArray(a.beastSummons) ? a.beastSummons : [], pendingDogs: Array.isArray(a.pendingDogs) ? a.pendingDogs.filter((d, i, all) => d && typeof d.key === "string" && typeof d.wildId === "string" && all.findIndex((x) => x && x.key === d.key) === i) : [], ownedNodes: Array.isArray(a.ownedNodes) ? a.ownedNodes : [], affinityChits: a.affinityChits || 0, namedMerges: a.namedMerges || {}, mergeLedger: Array.isArray(a.mergeLedger) ? a.mergeLedger : [], tutorCycle: a.tutorCycle || { cycle: -1, drills: 0, paid: 0 }, ...fameKeys(a), buskCycle: a.buskCycle || { cycle: -1, busked: 0 }, marks: Array.isArray(a.marks) ? a.marks : [], nodeStyles: a.nodeStyles || {}, rewriteLog: Array.isArray(a.rewriteLog) ? a.rewriteLog : [], schoolKeys: Array.isArray(a.schoolKeys) ? a.schoolKeys : [], deaths: Array.isArray(a.deaths) ? a.deaths : [], graduations: Array.isArray(a.graduations) ? a.graduations : [], teachRights: Array.isArray(a.teachRights) ? a.teachRights : [], declines: a.declines || {}, gaps: Array.isArray(a.gaps) ? a.gaps : [], rematch: a.rematch || {}, stillSeals: a.stillSeals || 0, sealed: a.sealed || null, stars: Array.isArray(a.stars) ? a.stars : [], heirloom: a.heirloom ?? null, gatelessCount: a.gatelessCount || 0, doses: Array.isArray(a.doses) ? a.doses : [], burn: a.burn || 0, dopedBouts: Array.isArray(a.dopedBouts) ? a.dopedBouts : [], headlineOwned: !!a.headlineOwned, inspiration: a.inspiration || 0, sagas: a.sagas && Array.isArray(a.sagas.past) ? a.sagas : { active: null, past: [] }, tolls: Array.isArray(a.tolls) ? a.tolls : [], debts: Array.isArray(a.debts) ? a.debts : [], parts: { common: 0, uncommon: 0, rare: 0, ...(a.parts || {}) }, orgonite: Math.max(0, Math.floor(a.orgonite) || 0), feathers: Math.max(0, Math.floor(a.feathers) || 0), vessels: a.vessels && typeof a.vessels === "object" ? { shard: 0, bead: 0, orb: 0, ...a.vessels } : { shard: 2, bead: 2, orb: 1 }, pens: Array.isArray(a.pens) ? a.pens : [], market: a.market && typeof a.market === "object" ? a.market : null, deeds: a.deeds && typeof a.deeds === "object" ? a.deeds : {}, deedMemory: a.deedMemory && typeof a.deedMemory === "object" ? a.deedMemory : {}, contracts: a.contracts && typeof a.contracts === "object" ? { pacts: a.contracts.pacts || {}, active: a.contracts.active || null, blacklist: a.contracts.blacklist || {}, standing: a.contracts.standing || {}, log: Array.isArray(a.contracts.log) ? a.contracts.log : [] } : { pacts: {}, active: null, blacklist: {}, standing: {}, log: [] }, seenSystems: a.seenSystems && typeof a.seenSystems === "object" && !Array.isArray(a.seenSystems) ? a.seenSystems : {}, fruitStudyNotes: (() => { const n = a.fruitStudyNotes; if (!n || typeof n !== "object" || Array.isArray(n)) return { plant: {}, structure: {} }; const side = (k) => { const s = n[k]; if (!s || typeof s !== "object" || Array.isArray(s)) return {}; return Object.fromEntries(Object.entries(s).filter(([, c]) => typeof c === "string" && c)); }; return { plant: side("plant"), structure: side("structure") }; })(), refinements: normalizeRefinements(a.refinements), vesper: normalizeVesper(a.vesper) };   // W6.1: old saves start the journey empty   // O3: old saves normalize to {}   // Perfect Recall S6c: old saves normalize to empty plant/structure maps   // Vesper (MK1): old saves start with no chapters played
    // vessel economy ruling 1: a save with no vessels key predates the economy and gets one 2/2/1 deposit, once.
    // Paladin re-spec (2026-10-31, PALADIN.md): a saved victory over the Paladin carries the old pair; its kit now lives on Solfeggio + Strategic Commitment,
    // so the Warden's echo of it would lose every new card. Re-slot the saved pair; nothing else in the entry changes.
    { const v = d.victories?.paladin; if (v && migratePaladinPair(v) !== v) d.victories = { ...d.victories, paladin: migratePaladinPair(v) }; }
    // Interact IX3: the egg and the bird (interact/interact.js settleEgg). An old save has neither; a damaged one is dropped.
    if (!(Number.isInteger(a.egg?.left) && a.egg.left > 0)) delete d.egg; else d.egg = { left: a.egg.left, packed: a.egg.packed !== false };
    if (!a.bird || typeof a.bird !== "object") delete d.bird; else { d.bird = { ...a.bird, name: typeof a.bird.name === "string" && a.bird.name.trim() ? a.bird.name : null }; delete d.egg; }
    d.sageDream = a.sageDream && typeof a.sageDream.battles === "number" ? { battles: a.sageDream.battles, pvWins: a.sageDream.pvWins || 0 } : { battles: 0, pvWins: 0 };   // W5.3: the Sage's dream ladder
    { const obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {}; d.exiles = obj(a.exiles); d.crewRep = obj(a.crewRep); d.crewRepWhy = obj(a.crewRepWhy); }   // Exile T0a: an old save has neither; both default to empty
    { const BL = BondLedger(); d.bonds = BL ? BL.normalize(a.bonds) : (a.bonds && typeof a.bonds === "object" && !Array.isArray(a.bonds) ? a.bonds : {}); }   // Bonds B1: an old save has none and loads with {}
    { const BK = BankRules(); if (BK) d.bank = BK.normalizeBank(a.bank); }   // Seed Bank SB1: an old save has no bank and loads an empty one
    { const DR = DiveRules(); d.dive = DR ? DR.normalize(a.dive) : { read: {}, taken: {}, dives: 0, band: 1, opened: [1] }; }   // Sunken ruins R1: an old save has no dive record and loads an empty one
    { const ST = StoryRules(); if (ST) d.story = ST.normalize(a.story); }   // Story door ST1: an old save starts every campaign at its first scene; a broken part loads as its default
    d.relicGrants = Array.isArray(a.relicGrants) ? [...new Set(a.relicGrants.filter((id) => typeof id === "string" && id))] : [];   // Investor IV6: an old save has been given none
    d.lore = Lore() ? Lore().normalize(a.lore) : (a.lore || { unlocked: [], read: [] });   // TL1: a save from before the lore page starts with the free entries, unread
    d.cases = Casebook() ? Casebook().normalize(a.cases) : (a.cases && typeof a.cases === "object" ? a.cases : { open: {}, closed: [], convicted: {} });   // Investigate I5a: an old save has none and loads empty
    d.fence = normalizeFence(a.fence);   // Green Fence F0: absent means defaults
    d.sasquatch = normalizeSasquatch(a.sasquatch, d.wildFriends);   // SQ4A: persistent Sasquatch individual + wildFriends.sasquatch migration
    if ((a.beadSwallows?.sasquatch || 0) > 0 || (d.beastSummons || []).some((b) => b?.key === "sasquatch")) { const h = bringSasquatchHome(d); d.wildFriends = h.wildFriends; d.sasquatch = h.sasquatch; }   // R-20261225-68: a bead swallowed before the ruling counts as opened
    { const m = migrateAccountSouls(d); d.soulSeed = m.soulSeed; d.souls = m.souls; }   // Item Souls IS0: idempotent backfill for owned Care 150+ gear
    d.gotAway = normalizeGotAway(a.gotAway);   // TM3: an old save has none and loads empty
    d.allies = normalizeAllies(a.allies);   // AL1: an old save has no list and loads empty
    d.allyship = normalizeAllyship(a.allyship);   // Allyship AS1: an old save has none and loads empty
    d.campCalls = normalizeCampCalls(a.campCalls, d.allyship);   // Allyship AS2: the same
    return indexAllies(d);
  }
  // Fold the UI's earlier localStorage profile ({ xp, level, ... }) into a new account.
  // S2: `choose` asks for the first-pick block, but only a profile with no XP is a first launch; a profile
  // with XP is a played account, which migrates (done, never the scene) once the token model is on.
  function fromLegacyProfile(profile, opts = {}) {
    const xp = Math.max(0, profile?.xp || 0), level = levelFor(xp);
    const a = createAccount({ ...opts, choose: !!(opts.choose && !(xp > 0)) });
    const out = { ...a, xp, level, unlocked: unlocksUpTo(a, level) };
    if (xp > 0 && a.familiars && !a.familiars.done) {
      const familiars = migrateFamiliars({ order: a.order, perks: a.perks, seatPick: a.seatPick }, level);
      return { ...out, familiars, unlocked: unlocksUpTo({ ...a, familiars }, level) };
    }
    return out;
  }

  return { allyshipAllowsLove, earlyMantles, clearEarlyMantle, gotAwayIn, recordGotAway, campCall, answerCampCall, ALLYSHIP_STEPS, indexAllies, panelAllies, SOUL_RULES, slotCountForDraw, slotDraw, normalizeSouls, ensureItemSlotRoll, migrateAccountSouls, migratePaladinPair, friendsOf, friendsMadeIn, addFriends, normalizeSasquatch, settleSasquatch, sasquatchHome, openSasquatchBead, normalizeFence, learnedFormsOf, learnForms, formsTaughtIn, beaten, orbsOf, addOrbs, spendOrb, orbsWonIn, secretsOf, addSecret, formsOf, addForms, beatenIn, recordVictories, emissaryMet, recordEmissary, victoriesOf, cleanTandems, tandemsPassed, VERSION, rules, settleCourt, benefitOrder, createAccount, awardBattle, pendingDogsOf, petDogsFrom, namePendingDog, awardLearning, battleXp, unlockedSummons, loadoutOf, setLoadout, nextUnlock, unlocksUpTo, familiarGates, familiarWhy, familiarDeeds, dreamGates, tokensEarnedAt, migrateFamiliars, buyFamiliar, returnLastPick, serialize, deserialize, readSave, fromLegacyProfile, levelFor, spendPerk, stripLevels, perkMods, titlesOf, deedsFrom, noteDeeds, noteDeed, deedGate, studiedIn, recordStudied, pipStatus, claimPipNotebook, recordTea, teaSealsIn, normalizeVesper, vesperChaptersOf, vesperChapterOpen, completeVesperChapter, grantAlly, grantAllyship, allyshipStep, allyshipEnding };
});
