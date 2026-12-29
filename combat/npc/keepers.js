"use strict";
// NPC keepers: the registry (plain data). Spec: ~/loci-orbit/ready-to-review/claude-npc-faces-spec/specs/NPC_FACES.md sections 1 to 3,
// 7 and 13. Mala, 2026-10-30: "all of the windows need NPC faces and dialogue" (decision doc D1 to D12 approved at the recommendations).
//
// Slice S0 (this file's first landing): the whole registry and the WINDOWS table exist as data, but only Rama at the Town Hall is
// wired (`wired: true`). Slice S1 wires Sita (Home), Jatayu (the Archive family), Jambavan (Hiring Hall) and the Tallyman (Ledger House frame);
// `owes: true` marks a keeper whose entry reads the account's Seeds debt (the `owing` greeting). Slice S3 wires the Tallyman's `counters`
// (Pioneer, Talisman, Kaikeyi; the Smith is S5, staged art). A later slice sets `wired`, gives the keeper a `lines` key into keeper-lines.js and mounts the window.
// Art rules (spec section 13): a keeper whose faces are not on disk says so here (`status: "staged"` or `"missing"`) and no PNG path
// is built for it; sprite-manifest.js is generated and never hand-edited.
//
//   KEEPERS[id]      name, role, windows[], art { status, folder, pattern, map, fallback }, voice, lines, hook, perk, wired, slice
//   WINDOWS[id]      keeper (id | "contextual" | "served" | null), exempt (false | reason), fns[] (the ui.js/app.js functions that
//                    open it; tests/npc-windows.test.mjs fails when a new `show*` function is in none of these), at, slice
//   artPath(id, face) → "combat/sprites/<folder>/<file>" for a live face, else null (never another unit's face)
//   idlePath(id)      → the keeper's own idle.png (square crop fallback), else null
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatKeepers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FACES = ["neutral", "happy", "angry", "sad", "surprised"];
  const same = Object.fromEntries(FACES.map((f) => [f, f]));
  const std = (folder, pattern = "face-{x}.png", map = same) => ({ status: "live", folder, pattern, map, fallback: "idle" });
  // KEEPER_PERKS: Seeds perks P1 to P4 (spec section 7.2). OFF (decision D4); apply lives in account/keeper-perks.js (S7) and only fires while this is true.
  const KEEPER_PERKS = false;
  const STREAK_WINS = 3;     // a run of wins that earns the `streak` line (a code constant: the count is never in a line)
  const BIG_SPEND = 150;     // Seeds moved through a money keeper (Pioneer, Jambavan, Talisman, Kaikeyi, Tallyman) on the previous visit that earn the `big` line (R-20261103-04; the 150 is the builder's pick)
  const BIG_COUNT = 3;       // things done at a per-window keeper's window on the previous visit (Jatayu, Magistrate, Starfarer, Freemason; R-20261103-04 ruled "a per-window count" with no number: 3 is the builder's pick, a Decision for Mala if it should change)
  const BIG_BY_COUNT = new Set(["jatayu", "magistrate", "starfarer", "freemason"]);
  const IDLE_MS = 25000;     // one idle line, once per entry, after this long without input

  const KEEPERS = {
    arantxa: { name: "Arantxa", role: "Narrator", windows: ["townWalk", "homeHero", "practiceYard", "quietHouse", "classicMenu", "battleOver", "narratorWindow", "lore"], art: { status: "live", folder: "arantxa-leisure", pattern: "face-{x}.png", map: { neutral: "neutral", happy: "happy", angry: "angry", sad: "sad", surprised: "surprised" }, fallback: "idle" }, voice: "dry, warm, watchful", lines: "arantxa", hook: "H01", perk: null, wired: true, slice: "S4" },
    rama: { name: "Rama", role: "Scenarios", windows: ["townHall"], art: std("rama"), voice: "calm, formal, fair", lines: "rama", hook: "H02", perk: null, wired: true, slice: "S0",
      rematch: ["firstWall", "gapCourt", "rosterScrimmage", "warfare", "bossRush"] },   // the public Town Hall encounters a loss is remembered for (the secret ones never are)
    sita: { name: "Sita", role: "Home", windows: ["home"], art: std("sita"), voice: "gentle, practical", lines: "sita", hook: "H03", perk: null, wired: true, slice: "S1" },
    jatayu: { name: "Jatayu", role: "The Archive", windows: ["archive", "traitWeb", "studioRoster", "studioSheet", "crewWall", "artLibrary", "bondLedger"], art: std("jatayu"), voice: "old, exact, patient", lines: "jatayu", hook: "H04", perk: null, wired: true, slice: "S1" },
    pip: { name: "Pip", role: "The Bestiary", windows: ["bestiary"], art: { status: "live", folder: "pip", pattern: "portrait-{x}.png", map: { neutral: "neutral", happy: "smirk", angry: "annoyed", sad: "judgy", surprised: "focused" }, fallback: "idle" }, voice: "curious, crisp, bookish", lines: "pip", hook: "H20", perk: null, wired: true, slice: "MSK2" },   // MSK2 rework 3 (R-20261221-50): Pip is a civilian townsperson who keeps the Bestiary; Jatayu keeps the Archive and his other windows
    tallyman: { name: "The Tallyman", role: "Ledger House", windows: ["ledgerHouse"], art: std("neo-warden-tallyman", "portrait-{x}.png"), voice: "courteous, exact, a little grim", lines: "tallyman", hook: "H05", perk: null, wired: true, owes: true, slice: "S1", counters: { shop: "pioneer", gear: "smith", kiln: "talisman", stall: "kaikeyi" } },
    pioneer: { name: "Pioneer", role: "Field shop", windows: ["ledgerHouse"], art: std("pioneer"), voice: "cheerful, practical", lines: "pioneer", hook: "H06", perk: "P1", wired: true, slice: "S3" },
    smith: { name: "The Smith", role: "Gear and repair", windows: ["ledgerHouse"], art: std("smith"), voice: "terse, proud of the work", lines: "smith", hook: "H07", perk: "P2", wired: true, slice: "S5" },   // placeholder name (D6); faces landed by the Cutter (S5): he speaks at the Ledger House Gear counter
    talisman: { name: "The Talisman", role: "Kiln", windows: ["ledgerHouse"], art: std("talisman", "portrait-{x}.png"), voice: "patient, exact", lines: "talisman", hook: "H08", perk: null, wired: true, slice: "S3" },
    kaikeyi: { name: "Kaikeyi", role: "The Stall", windows: ["ledgerHouse"], art: std("kaikeyi", "portrait-{x}.png"), voice: "shrewd, cordial", lines: "kaikeyi", hook: "H09", perk: null, wired: true, slice: "S3" },
    ravana: { name: "Ravana", role: "Threat leaderboard", windows: ["threatBoard"], art: std("ravana"), voice: "boastful, never cruel", lines: "ravana", hook: "H11", perk: null, wired: true, slice: "S2" },
    hermes: { name: "Hermes", role: "Contract Board", windows: ["contractBoard"], art: std("hermes", "portrait-{x}.png"), voice: "quick, wry", lines: "hermes", hook: "H10", perk: null, wired: true, slice: "S2" },
    jambavan: { name: "Jambavan", role: "Hiring Hall", windows: ["hiringHall"], art: std("jambavan"), voice: "gruff, fatherly", lines: "jambavan", hook: "H12", perk: "P3", wired: true, slice: "S1" },
    magistrate: { name: "The Magistrate", role: "The Codex", windows: ["codex"], art: { status: "live", folder: "magistrate", pattern: "heads/{x}.png", map: { neutral: "neutral", happy: "smile", angry: "angry", sad: "hurt", surprised: "focused", tired: "tired" }, fallback: "idle" }, voice: "formal, dry", lines: "magistrate", hook: "H13", perk: null, wired: true, slice: "S4" },   // six non-standard heads, mapped (D7); a true surprised head is art request A3
    freemason: { name: "The Freemason", role: "Scribing desk", windows: ["scribingDesk"], art: { status: "live", folder: "freemason", pattern: "face-{x}.png", map: { neutral: "neutral", happy: "amused", angry: "angry", sad: "tired", surprised: "thinking", speaking: "speaking" }, fallback: "idle" }, voice: "measured, craftsmanlike", lines: "freemason", hook: "H14", perk: null, wired: true, slice: "S4" },   // seven non-standard faces, mapped (D7); a true surprised face is art request A4
    madScientist: { name: "The Mad Scientist", role: "The Lab", windows: ["lab"], art: std("mad-scientist"), voice: "delighted, cross, exact", lines: "madScientist", hook: "H15", perk: "P4", wired: true, slice: "S5" },
    starfarer: { name: "The Starfarer", role: "Workshop", windows: ["workshop"], art: std("starfarer"), voice: "far-seeing, unhurried", lines: "starfarer", hook: "H16", perk: null, wired: true, slice: "S4" },
    lakshmana: { name: "Lakshmana", role: "School", windows: ["school"], art: std("lakshmana"), voice: "earnest, strict, fair", lines: "lakshmana", hook: "H17", perk: null, wired: true, slice: "S2" },
    gambler: { name: "The Gambler", role: "Town square", windows: ["square", "proposeStakes", "sweatIt", "cardtable"], art: std("gambler", "portrait-{x}.png"), voice: "easy, risky, friendly", lines: "gambler", hook: "H18", perk: null, wired: true, slice: "S2", counters: { cardtable: "gambler" } },   // C6a re-cut: the self counter so counterKeeper("cardtable", "cardtable") resolves and Talk answers fold:cardtable (without it the fold event falls back to fold:scenarios)
    owl: { name: "Owl the Observer", role: "The Courthouse", windows: ["courthouse"], art: std("owl-observer", "portrait-{x}.png"), voice: "keen, patient, dry", lines: "owl", hook: null, perk: null, wired: true, slice: "OW1" },   // OW1 (claude-owl-observer-spec): the Courthouse keeper; hook null, only mount-time and idle lines (Kevel AD return 1)
    museumKeeper: { name: "The Cyanotype Artist", role: "The Museum", windows: ["museum"], art: std("cyanotype_artist", "heads/{x}.png"), voice: "quiet, reverent", lines: "museum", hook: "H19", perk: null, wired: true, slice: "CK1" },   // CK1 (claude-cyanotype-keeper-spec; R-20261203-46): Mala gave the Museum to the Cyanotype Artist (characters.cyanotype_artist, a permanent ally); her heads/ portraits; H19 has no chip handler yet
  };

  const w = (keeper, at, fns, slice, exempt = false) => ({ keeper, exempt, fns, at, slice });
  // All 40 rows of spec section 1. `served`: a face and dialogue already stand there (windows 28, 37, 38 via Arantxa's narrator, 40).
  const WINDOWS = {
    homeHero: w("arantxa", "app.js:96", ["renderDuels"], "S4"), practiceYard: w("arantxa", "app.js:126", ["renderDuels"], "S4"),
    walkLibrary: w(null, "app.js:57", ["renderLibrary"], null, "Explainer Library content, not the Loci game"),
    quietHouse: w("arantxa", "app.js:262", ["campaignBoard"], "S4"),
    townWalk: { ...w("arantxa", "ui.js:showTown", ["showTown"], "TS2"), line: "Welcome home. Rest up. You'll need it." },   // the main screen: her one line, in Mala's words, every time; the Mad Scientist speaks in the Lab
    townHall: w("rama", "ui.js:1181", ["showSetup"], "S0"),
    home: w("sita", "ui.js:1236", ["showSetup"], "S1"), archive: w("jatayu", "ui.js:showTown", ["showTown"], "S1"),
    bestiary: w("pip", "ui.js:2038", ["showBestiary"], "MSK2"), traitWeb: w("jatayu", "ui.js:1573", ["showTraitWeb"], "S1"),
    studioRoster: w("jatayu", "ui.js:1903", ["showStudio"], "S1"), studioSheet: w("jatayu", "ui.js:1938", ["showStudio"], "S1"),
    crewWall: w("jatayu", "ui.js:1854", ["showStudio"], "S1"), artLibrary: w("jatayu", "ui.js:1801", ["showStudio"], "S1"),
    ledgerHouse: w("tallyman", "ui.js:1681", ["showAccount"], "S1"),
    threatBoard: w("ravana", "ui.js:1234", ["showSetup"], "S2"), contractBoard: w("hermes", "ui.js:1083", ["showBoard"], "S2"),
    hiringHall: w("jambavan", "ui.js:1100", ["showHall"], "S1"), codex: w("magistrate", "ui.js:1119", ["showCodex"], "S4"),
    courthouse: w("owl", "ui.js:showCourthouse", ["showCourthouse"], "OW1"),
    scribingDesk: w("freemason", "legacy/workshop-ui.js:4", [], "S4"), lab: w("madScientist", "ui.js:1157", ["showLab"], "S5"),
    sheet: w("contextual", "ui.js:showSheet", ["showSheet"], "S6"),   // Fame F3a: the character sheet has no keeper of its own; S6 (the overlay resolver) names who speaks there (FAME.md 10.2 The sheet + 10.8 slicing row; differs from 10.6's exemption wording, disclosed in the shelf NOTE)
    skills: w("contextual", "ui.js:showSkills", ["showSkills"], "S6"),
    roomOfTrials: w("contextual", "summons/room-of-trials.js:mount", [], "S6"),
    workshop: w("starfarer", "ui.js:1386", ["showWorkshop", "showWorkshopHub"], "S4"), school: w("lakshmana", "ui.js:1514", ["showSchool"], "S2"),
    square: w("gambler", "ui.js:1551", ["showBusk"], "S2"), cardtable: w("gambler", "ui.js:showCardTable", ["showCardTable"], "S6"), classicMenu: w("arantxa", "ui.js:1181", ["showSetup"], "S4"),
    battleSidePanel: w(null, "ui.js:673", [], null, "control surface: owns the Dialogue toggle, no keeper"),
    teachCard: w("contextual", "ui.js:2653", ["showTeachCard"], "S6"), mindDuel: w("served", "ui.js:4450", [], null, "already served: portraitMarkup"), sumoPicks: w("served", "modes/sumo-window.js", [], null, "already served: portraitMarkup"),
    multitudes: w("contextual", "ui.js:4692", ["showMultitudesCard"], "S6"), audition: w("contextual", "ui.js:4703", ["showAuditionCard"], "S6"),
    proposeStakes: w("gambler", "ui.js:4760", ["showStakesCard"], "S6"), sweatIt: w("gambler", "ui.js:4800", ["showStakeCard"], "S6"),
    vowCard: w("contextual", "ui.js:4819", ["showVowCard", "showVowConfirm"], "S6"),
    communeQuestion: w("contextual", "ui.js:4895", ["showCommuneQuestion", "showAwakenQuestion", "showNameDreamQuestion"], "S6"), summonQuestion: w("contextual", "ui.js:4948", ["showSummonQuestion"], "S6"),
    battleOver: w("arantxa", "ui.js:5339", [], "S4"), cutscenePopups: w("served", "ui.js:327", [], null, "already served: faceFile"),
    narratorWindow: w("arantxa", "ui.js:2056", [], "S4"), dispatch: w("chief", "law/dispatch.js:45", [], null, "radio voice only (decision D9)"),
    saveBroken: w(null, "ui.js:1329", ["showSaveBroken"], null, "system overlay (broken save guard, 2026-11-03): plain words about the player's data, no keeper"), firstPick: w(null, "ui.js:1340", ["showFirstPick"], null, "its own scene (Familiar S2, 2026-11-03): the first-launch familiar choice"),
    enemyBubbles: w("served", "ui.js:3883", ["showDialogueFrom"], null, "already served: speakers.js heads"),
    bondLedger: w("jatayu", "bonds/ledger-ui.js:mount", [], "S1"),   // Bonds B1 (claude-bonds-spec, R-20261122-11): the Bonds window opens inside Jatayu's strip from its Bonds button, no show* function
    dive: w(null, "ui.js:showDive", ["showDive"], null, "a dive is silent: the lamp and the breath bar are the only voices (sunken ruins R1, claude-sunken-ruins-spec 4.1)"),
    story: w(null, "ui.js:showStory", ["showStory"], null, "Malaman tells his own story; no keeper speaks over him (story door ST1, claude-malaman-story-spec)"),
    disheartened: w(null, "ui.js:showDisheartenedPopup", ["showDisheartenedPopup"], null, "system notice at battle start (Disheartened, R-20261128-04): the Trial penalty in plain words before the fight, no keeper (1.3.583 merge)"),
    christmasTalk: w(null, "ui.js:showTalkDown", ["showTalkDown"], null, "the Christmas Villain's daughter speaks for herself in it; no keeper speaks over her (Talk Her Down, CVD2)"),
    palace: w(null, "ui.js:showPalace", ["showPalace"], null, "residents speak for themselves in the topic panel; the hall keeps no keeper (mind palace MP1)"),
    allyCamp: w(null, "ui.js:showAllyCamp", ["showAllyCamp"], null, "your allies speak for themselves at camp; no keeper speaks over them (Allyship AS2)"),
    lore: w("arantxa", "ui.js:showLore", ["showLore"], "S4"),   // the lore page (TL2, gemini-thinning-lore-spec)
    museum: w("museumKeeper", "ui.js:showMuseum", ["showMuseum"], "S6"),   // Museum M2: the town door's panel; CK1: the Cyanotype Artist keeps it (R-20261203-46)
    lucidDream: w(null, "ui.js:showLucidDream", ["showLucidDream"], null, "you are alone in your own dream; no keeper speaks over it (Lucid Dreaming LD1)"),
    familiarPicker: w("contextual", "ui.js:showFamiliarPicker", ["showFamiliarPicker"], "S6"),   // Familiar S3 (codex-familiar-s3-build rev 1): the familiar collection, opened from the field and from the battle's Familiars command; like the summon card, S6 names who speaks
  };

  const art = (id) => KEEPERS[id]?.art || null;
  // A live keeper's face file for an expression, or null (staged, missing, or an expression the sheet lacks). Never a guess.
  function artPath(id, face) {
    const a = art(id);
    if (!a || a.status !== "live" || !a.folder || !a.pattern) return null;
    const file = a.map[face];
    return file ? `combat/sprites/${a.folder}/${a.pattern.replace("{x}", file)}` : null;
  }
  const idlePath = (id) => { const a = art(id); return a && a.folder && a.fallback === "idle" ? `combat/sprites/${a.folder}/idle.png` : null; };
  const keeperFor = (windowId) => { const row = WINDOWS[windowId], k = row && KEEPERS[row.keeper]; return k ? { id: row.keeper, ...k } : null; };

  return { FACES, KEEPERS, WINDOWS, KEEPER_PERKS, STREAK_WINS, BIG_SPEND, BIG_COUNT, BIG_BY_COUNT, IDLE_MS, artPath, idlePath, keeperFor };
});
