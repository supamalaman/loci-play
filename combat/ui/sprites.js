"use strict";
// Combat UI part: sprite & portrait tables, facing, trueFormSummary, and eventScenes (U2, gemini-ui-split-spec).
(function (root) {
  const C = root.ConceptCombatContent;
  const W = root.ConceptCombatWild;
  const PF = root.ConceptCombatPlantFacts;
  const CM = root.ConceptCombatCommunion;
  const TEXT_SCENE_MS = 3800;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function trueFormSummary(a) {
    const form = root.ConceptCombatSummons?.activeForm(a); if (!form) return "";
    const T = form.technique, state = a.summon.technique;
    const traits = (form.traits || []).map(t => `<span title="${esc(t.text)}">${esc(t.name)}</span>`).join(" · ");
    const tech = T ? `<div class="cc-muted" title="${esc(T.text)}">Technique: ${esc(T.name)} · ${state?.cooldown > 0 ? `ready in ${state.cooldown} turn${state.cooldown === 1 ? "" : "s"}` : "ready at its next turn"}</div>` : "";
    return `${traits ? `<div class="cc-muted">Traits: ${traits}</div>` : ""}${tech}`;
  }
  const SPRITE = { warden: "#e9c46a", pathfinder: "#d98bd0", sieve: "#8fb3ff", student: "#8fb3ff",
    earthkeeper: "#b29a70", ranger: "#8db4d4", rain: "#66b7c7", mason: "#c58a69", ecology: "#86c88c",
    planner: "#bc9be8", gardener: "#a8cc75", arantxa: "#e392be", last_span: "#d6c4a0",
    actor: "#e392be", supermodel: "#f2b8cc", agi: "#82d7df", scientist: "#94bde8", "animal-tamer": "#a8cc75", "police-officer": "#84a7e8", "patrol-officer": "#c9e04f", magistrate: "#3b5ba9", architect: "#d8b277", soldier: "#d48b72", "yoga-instructor": "#bea0ea", president: "#d8dff0",
    cyph: "#7dc695", maid: "#c9ad8b", general: "#6f7c4a", bastet: "#d8b45a", the_king: "#d9b66a", mitsuko: "#d58b9e", "mitsuko-true-form":"#c09aff", inner_child: "#ecd18b", perimeter_guardian: "#87b9a5", napoleon: "#c99344", kobe: "#5bb0a0", aristotle: "#d4ca9e", genghis_khan: "#b97359", zherm: "#8acb7b", little_king: "#e6ba64", director: "#c9a0dc",
    "visitor-grey": "#b9c6c9", "visitor-ship": "#4f7fd6", "visitor-scientist": "#9fb6d6", "warden-symbiote": "#3fae6a", "kaiju-form": "#6f8a3a", "oni-form": "#c0392b", "neo-warden-dragon": "#3fd36b", "neo-warden-cyberpunk": "#c9a24a", "neo-warden-purple-neon": "#a95df0",
    "hooded-cyber-rogue": "#8f7ae8", "child-of-the-future": "#f2d38a", "futuristic-armored-ninja": "#7fb2d9" };
  const TRUE_FORM_SPRITES = ["genghis-khan-true-form", "kobe-true-form", "perimeter-guardian-true-form", "aristotle-true-form", "little-king-true-form", "inner-child-true-form", "zherm-true-form", "napoleon-true-form", "the-king-true-form"];
  for (const key of TRUE_FORM_SPRITES) SPRITE[key] = "#d8b45a";
  const MAX_SPRITES = ["cyber-napoleon", "mitsuko-max", "max-khan"];   // MAX forms (beyond true form; permanent for the stay)
  for (const key of MAX_SPRITES) SPRITE[key] = "#d9ccff";
  const PLAYER_POSES = ["idle", "walk", "cast", "block", "punch", "knocked-out"];
  const SPRITE_DIR = { "marine-chemist": "marine-chemist", tourist:"tourist", kaiba:"kaiba", "neo-warden":"neo-warden", "paladin-crusader":"paladin-crusader", archivist:"archivist", "archivist-kaiba":"archivist-kaiba", warden: "player", pathfinder: "pathfinder", sieve: "sieve", student: "student", "student-journeyman": "student-journeyman", "student-master": "student-master",
    earthkeeper: "earthkeeper", ranger: "ranger", rain: "rain", mason: "mason", ecology: "ecology", "animal-tamer": "animal-tamer", "police-officer": "police-officer", "patrol-officer": "patrol-officer", magistrate: "magistrate",
    planner: "planner", gardener: "gardener", arantxa: "arantxa", last_span: "last-span",
    actor: "actor", "actor-m": "actor-m", "actor-f": "actor-f", supermodel: "supermodel", agi: "agi", scientist: "scientist", architect: "architect", soldier: "soldier", "yoga-instructor": "yoga-instructor", president: "president", "knight": "knight", "paladin": "paladin", "pharaoh": "pharaoh", "daedalus": "daedalus", "samurai": "samurai", "gemini": "gemini", "wizard": "wizard", "jujutsu-sorcerer": "jujutsu-sorcerer", "super-hero": "super-hero", "super-heroine": "super-heroine", "super-villain": "super-villain", "defective-machine": "defective-machine", "teleporter": "teleporter", "mutant-boar": "mutant-boar", "boarman": "boarman", "anime-protagonist": "anime-protagonist", "mma-fighter": "mma-fighter", kickboxer: "kickboxer", fighting_coach: "fighting-coach", "fighting-coach": "fighting-coach", freemason: "freemason", "detective": "detective",
    rapper:"rapper", musician:"musician", bard:"bard", "jazz-musician":"jazz-musician", ninja: "ninja", "agent-swarm":"agent-swarm", thief: "thief", dream_hound: "hound", dream_witness: "witness", dream_amber: "amber-host", dream_salt: "salt-heir", dream_customer: "unfinished-customer", customer: "customer", "police-officer": "police-officer", "patrol-officer": "patrol-officer",
    "dream-vampire": "dream-vampire", "dream-mummy": "dream-mummy", "dream-skeleton": "dream-skeleton",
    "dream-frankenstein": "dream-frankenstein", greek_hero: "greek-warden", "greek-warden": "greek-warden", "dream-zombie": "dream-zombie", "dream-werewolf": "dream-werewolf", "dream-ghost": "dream-ghost", "gold-form": "gold-form",
    "living-toy": "living-toy",   // a Toymaker's Wind-Up Toy (engine/christmas-toys.js, CVD1t)
    "navy-officer": "navy-officer", "orange-tech-fighter": "orange-tech-fighter", dragon: "dragon-boss", oni: "oni-boss", kaiju: "kaiju-boss", "gaia-wounded": "gaia-wounded", "gaia-accord": "gaia-accord", gaia: "gaia-accord", emissary: "emissary-boss", tallyman: "tallyman", christmasVillain: "christmas-villain", cosmos: "cosmos", supernova: "supernova", "malaman-teen": "malaman-teen", "christmas-villains-daughter": "christmas-villains-daughter", "special-ops-officer": "special-ops-officer", "heavy-duty-soldier": "heavy-duty-soldier", sealednext: "sealednext", sealedr3: "sealedr3", sasquatch: "sasquatch",   // Gaia as the boss rush fields her (modes/boss-rush.js); accord = restored ally form (land.js setGaiaForm)
    esker: "esker", "modern-artist": "modern-artist", "field-botanist": "field-botanist", cyph: "cyph", hypebeast: "hypebeast", "tech-billionaire": "tech-billionaire", "oil-billionaire": "oil-billionaire", doctor: "doctor", odysseus: "odysseus", maid: "maid", anime_duelist: "anime-duelist", snail_knight: "snail-knight", "snail-knight": "snail-knight", duck_goliath: "duck-goliath", "duck-goliath": "duck-goliath", "anime-duelist": "anime-duelist", general: "general", bastet: "bastet", the_king: "the_king", mitsuko: "mitsuko", "mitsuko-true-form":"mitsuko-true-form", inner_child: "inner_child", perimeter_guardian: "perimeter_guardian",
    napoleon: "napoleon", kobe: "kobe", aristotle: "aristotle", genghis_khan: "genghis_khan", zherm: "zherm", little_king: "little_king", "monkey-king": "monkey-king", director: "director", barbarian: "barbarian", clockwork: "clockwork", rogue: "rogue", medusa: "medusa", cleric: "cleric", steam_walker: "steam_walker", ornithopter: "ornithopter", engineer: "engineer",
    mycologist: "mycologist", hacker: "hacker", sailor: "sailor", astronaut: "astronaut", "ritual-chanter": "ritual-chanter", mangaka: "mangaka", "aviator-hero": "aviator-hero", "jiang-qing": "jiang-qing", "android-maker": "android-maker", origamist: "origamist", starfarer: "starfarer", pioneer: "pioneer",
    celestial_priestess: "celestial_priestess", cyanotype_artist: "cyanotype_artist", new_oni: "new_oni", artemesia: "artemesia", fbi_agent: "fbi_agent", telekinetic_hero: "telekinetic_hero", deepsea_warrior: "deepsea_warrior", black_armor: "black_armor", oni_yokozuna: "oni_yokozuna", black_swan_warrior: "black_swan_warrior", forest_spirit: "forest_spirit", neon_dj: "neon_dj", cloaked_drifter: "cloaked_drifter", neon_idol: "neon_idol", jpop_idol: "jpop_idol", mao_zedong: "mao_zedong", ember_judge: "ember_judge", devouring_mother: "devouring_mother", tactical_operative: "tactical_operative", celest_crystal: "celest-crystal", "celest-crystal": "celest-crystal", cuban_rooster: "cuban-rooster", "cuban-rooster": "cuban-rooster",
    frogan: "frogan", shaman: "shaman", "feathered-shaman": "feathered-shaman", hedge_witch: "hedge_witch", robot_mechanic: "robot_mechanic",
    "visitor-grey": "visitor-grey", "visitor-ship": "visitor-ship", "visitor-scientist": "visitor-scientist", "warden-symbiote": "warden-symbiote", "kaiju-form": "kaiju-form", "oni-form": "oni-form", "neo-warden-dragon": "neo-warden-dragon", "neo-warden-cyberpunk": "neo-warden-cyberpunk", "neo-warden-purple-neon": "neo-warden-purple-neon",   // learned forms (2026-10-17): both face left (the default)
    "hooded-cyber-rogue": "hooded-cyber-rogue", "child-of-the-future": "child-of-the-future", "futuristic-armored-ninja": "futuristic-armored-ninja",   // Longtermism (2026-10-22): the rogue faces right; the Child faces right; the ninja reads left (default)
    "martial-artist": "martial-artist", "martial-artist-ascended": "martial-artist-ascended",   // Martial Artist (2026-10-22): base + gold ascended form
    raven: "raven", "raven-flying": "raven-flying", mosaic: "mosaic", greedigut: "greedigut", cryptobiosphere: "cryptobiosphere", triumvirate_hero: "triumvirate_hero",   // Raven K2: faces right in the sheet (cut-build NOTE); dodge and knockback recoil left; Mosaic (T2a summon / Ordeal)
    "goethe": "goethe", "goethe-true-form": "goethe-true-form", "goethe-ascended": "goethe-ascended",   // Goethe hot-build (2026-10-27): Young palace summon + True-Form Dream manifestation + Ascended Scholar max form (art only; no engine wiring yet)
    "roman-emperor": "roman-emperor", "greek-hero": "greek-hero",   // Roman Emperor S1 (2026-11-24): callable normal form + Marcus Aurelius true form (the greek-hero folder holds Marcus art per cursor-marcus-aurelius-cut)
    storm_mage: "storm_mage", tree_spirit: "tree_spirit", disheveled_politician: "disheveled_politician", astral_security: "astral_security", mesoamerican_priestess: "mesoamerican_priestess",
    celestial_astral: "celestial_astral", moonflower: "moonflower", archivist_elf: "archivist_elf", bard_elf: "bard_elf", lying_lawyer: "lying_lawyer",   // hot builds wave 4 (2026-10-23)
    "hot-pot-berserker": "hot-pot-berserker", chef: "chef", seedkeeper: "seedkeeper", memorialist: "memorialist", pearl_diver: "pearl_diver", ferryman: "ferryman",   // hot builds wave 5 (2026-10-24): Posterity + Wake 3v3 buildup
    "teal-eel": "teal-eel", "remora-adventurer": "remora-adventurer",   // Wake hot builds (2026-11-11): sheets cut the same day; both sheets face right (eel: re-checked by eye 2026-11-12, Fid BD inbox row; set in SPRITE_FACES_RIGHT below)
    "florence-oloo": "florence-oloo", "chitinous-archbishop": "chitinous-archbishop", "chitin-bishop": "chitin-bishop", "creature-combat": "creature-combat", eldritch: "eldritch",   // Hot-build cuts F1, the Forum five (Gunwale BD, 2026-11-14)
    "treasure-hunter": "treasure-hunter", treasure_hunter: "treasure-hunter", "golden-relic-hunter": "golden-relic-hunter",   // the Treasure Hunter (TH1): base form and the gold relic form (state relicGold swaps unit.sprite)
    orgonite_trooper: "manavu-anti-gravity-soldier", leviathan_suit: "manavu-anti-gravity-blue", scale_firmware: "manavu-future-warrior-crimson-reptilian", white_jacket_gunner: "manavu-future-warrior-white-jacket-gunner", bronze_admin: "manavu-space-admin-bronze-hooded", horned_suit: "manavu-space-admin-crimson-horned",
    "manavu-anti-gravity-soldier": "manavu-anti-gravity-soldier", "manavu-anti-gravity-blue": "manavu-anti-gravity-blue", "manavu-future-warrior-crimson-reptilian": "manavu-future-warrior-crimson-reptilian", "manavu-future-warrior-white-jacket-gunner": "manavu-future-warrior-white-jacket-gunner", "manavu-space-admin-bronze-hooded": "manavu-space-admin-bronze-hooded", "manavu-space-admin-crimson-horned": "manavu-space-admin-crimson-horned",
    hanuman: "hanuman", "hanuman-chibi": "hanuman-chibi", "hanuman-giant": "hanuman-giant", jambavan: "jambavan", rama: "rama", lakshmana: "lakshmana", sita: "sita", "auditor-goblin": "auditor-goblin", auditor_goblin: "auditor-goblin", "magenta-trickster": "magenta-trickster", magenta_trickster: "magenta-trickster", hypnotist: "hypnotist", ravana: "ravana", kumbhakarna: "kumbhakarna", "shadow-archer": "shadow-archer", mandodari: "mandodari", surpanakha: "surpanakha", jatayu: "jatayu",   // Hanuman (2026-10-24): base, monkey and giant forms (State Kit body.sprite)
    bard_artificer: "bard-artificer", big_game_hunter: "big-game-hunter", burlesque_dancer: "burlesque-dancer", gladiatrix: "catgirl-gladiatrix", clown: "clown", mma_fighter_alternate: "mma-fighter-alternate", hermes: "hermes", kaikeyi: "kaikeyi",
    "the-investor": "the-investor", the_investor: "the-investor", "investment-ledger": "investment-ledger",
    "arctic-guardian": "arctic-guardian", arctic_guardian: "arctic-guardian",   // the Arctic Guardian (AG2, claude-arctic-guardian-cut): unit.sprite is the folder name, pickers may ask by character id
    "dark-elf-warrior": "dark-elf-warrior", dark_elf_warrior: "dark-elf-warrior",   // DE2: the character and sprite keys share the cleared cut
    "brood-mite": "brood-mite",   // the Insect Kaiju's brood (true-forms.js callBrood): art cut 2026-11-01, registered 2026-11-08 (claude-bestiary-art-b1-build); until then the Bestiary and the battle drew a placeholder
    "tofu-yokai": "tofu-yokai", "tofu-archer": "tofu-archer", "tofu-warden": "tofu-warden",   // the Tofu trio (random-event pack, landed 1.3.497 without art): art registered 2026-11-08 (claude-tofu-trio-art-build)
    cactusguard: "cactusguard", cactuswar: "cactuswar", pixel_treant: "pixel-treant",   // warrior hot-builds wave 6 (Muse Berry BD, 2026-10-29); facing reviewed 2026-11-07 (claude-sprite-facing-fix-build): these keys are set right-facing in SPRITE_FACES_RIGHT below
    "bard-artificer": "bard-artificer", "big-game-hunter": "big-game-hunter", "burlesque-dancer": "burlesque-dancer", "mma-fighter-alternate": "mma-fighter-alternate", "catgirl-gladiatrix": "catgirl-gladiatrix", chef: "chef" };   // fighter hot-builds wave 6 (Muse Berry BD, 2026-10-29): facing unreviewed, default left; kebab keys added RETURN-2 T-1 (renderer queries unit.sprite, the kebab art id — fighting_coach precedent); chef cut-in (Berry CU, 2026-10-30)
  for (const key of TRUE_FORM_SPRITES) SPRITE_DIR[key] = key;
  Object.assign(SPRITE, { greek_hero: "#c8a24a", "greek-warden": "#c8a24a" });   // Greek Hero GH1: the class art (greek-hero/ is the Roman Emperor's Marcus Aurelius, Wythe AP 2026-12-05)
  for (const key of MAX_SPRITES) SPRITE_DIR[key] = key;
  const TREEANT_SPRITES = ["treeant-banyan", "treeant-bristlecone"];   // per-type Treeant art (keys match their folders)
  for (const key of TREEANT_SPRITES) SPRITE_DIR[key] = key;
  const CARD_FAMILIARS = ["ember-moth", "hedge-sprite", "gatepost-sentry", "stone-warden", "pair-of-lanterns", "long-memory"];   // Battle Cards C3: the summon cards' familiars (keys match their sprite folders and their card art keys)
  for (const key of CARD_FAMILIARS) SPRITE_DIR[key] = key;
  const WILD_SPRITES = ["termites", "feral-pig", "nettle-caterpillar", "ducks", "porgy", "kraken", "pariah-dog", "wild-chicken", "moa", "bengal-tiger"];   // loop#1a2a065b07f: every wild unit sprite (monsters-data.js; keys match their folders). gaia-wounded and sasquatch were already listed above. Without a row the Tourist's postcard falls back to a club symbol.
  for (const key of WILD_SPRITES) SPRITE_DIR[key] = key;
  SPRITE["the-investor"] = SPRITE.the_investor = "#d4ae57";
  SPRITE["investment-ledger"] = "#f3d88a";
  SPRITE_DIR.control = "control";   // benchmark instrument (docs/control.md); its sheet faces right (eye-checked 2026-11-07, reversing the 2026-10-20 call), so it is in SPRITE_FACES_RIGHT below
  SPRITE_DIR["aziza-tenant"] = "aziza-tenant"; SPRITE_DIR.kaipo = "kaipo";   // Kaipo (KA1; claude-kaipo-cut)
  SPRITE_DIR.vesper = "vesper";   // Vesper Vale MK1 (muse-vesper-arrival-spec): the red-dress look; hostess red and widow black land with their cuts
  for (const key of ["golden-stag", "maricha-deer"]) { SPRITE_DIR[key] = key; SPRITE[key] = "#e0ad4e"; }   // Maricha's two golden deer (content.js marichaDeer looks)
  for (const key of ["cat-owl", "magical-slug", "monkey-companion"]) SPRITE_DIR[key] = key;   // FW1 familiars (cursor-familiar-art-wave-spec): the summon rows carry these hyphen folders as `sprite`
  for (const key of ["instar-larva", "instar-pupa", "instar-imago"]) SPRITE_DIR[key] = key;   // Character Archive 1a21b032f85: the Instar forms' sheets ship but had no registered package, so the Archive resolved them to null
  SPRITE_DIR["ancestral-fox"] = "ancestral-fox"; SPRITE["ancestral-fox"] = "#cfe3ea";   // Ancestral Fox (shaman guest, loop 1a2971b7417): the sheet ships all six player poses, so the default pose list fits
  const SUMMON_SPRITES = ["the_king", "mitsuko", "inner_child", "perimeter_guardian", "napoleon", "kobe", "aristotle", "genghis_khan", "zherm", "little_king", "raven"];
  SUMMON_SPRITES.push("raven-flying");   // Raven R5: faces right, like the walking bird
  SUMMON_SPRITES.push("mosaic");   // Mosaic (T2a summon / Ordeal): faces right
  SPRITE_DIR.homunculus = "homunculus"; SUMMON_SPRITES.push("homunculus"); SPRITE.homunculus = "#8f2438";   // the Alchemical Homunculus, the second tandem (T3): walk, punch and block face right
  SPRITE.archivist="#ddad58";SPRITE["archivist-kaiba"]="#ddad58";
  SPRITE.mosaic = "#7da8c3";
  SPRITE["roman-emperor"] = "#a83a32"; SPRITE["greek-hero"] = "#b8ad8a";   // Roman Emperor S1: imperial red, worn marble
  SPRITE.greedigut = "#e8e4d8";
  SPRITE.cryptobiosphere = "#6b8f5e";
  SPRITE.triumvirate_hero = "#2f7d4a";   // hot builds trio T3a: claude-triumvirate-cut (green, gold and red)   // Exile G1: claude-greedigut-cut
  SPRITE["modern-artist"]="#df93d4"; SPRITE["field-botanist"]="#8fbf6a"; SPRITE.kickboxer="#d9a441"; SPRITE.fighting_coach="#c7584a"; SPRITE["fighting-coach"]="#c7584a";
  SPRITE.dream_customer="#c5a8de";
  SPRITE.customer="#d7b07a";
  SPRITE.kaiba="#dd9a4a"; SPRITE.kaipo="#d39a5c";
  SPRITE["neo-warden"]=SPRITE.warden; SPRITE["student-journeyman"]=SPRITE["student-master"]=SPRITE.student;
  const FOOT_DROP = { kraken: .5 };   // tiles lower than the middle of its body: the Kraken's splash lies on the water it fills, where a standing boss has its feet
  const BIG_UNIT_SCALE = 3.05;   // the 2x2 bosses (dragon, oni, kaiju) are drawn at this scale
  const SPRITE_SCALE = { "auditor-goblin":0.6, inner_child: 0.72, "inner-child-true-form": 0.72, "nettle-caterpillar": 0.72,   // the caterpillar art is wide: at full height it spanned more than its tile (Mala, 2026-10-27: "it doesnt take much for a caterpillar to be giant")
    dragon: 3.05, oni: 3.05, kaiju: 3.05,
    "mitsuko-max": 1.17, "max-khan": 2.2   /* MX2: a 2x1 mount; the 2x2 bosses draw at 3.05 */,   // MX1: the sun halo is the top 14% of her MAX idle; 1.17 draws her body at her true form's height (lineup: claude-max-mitsuko-build qa-evidence)
    hanuman: 1.2, "hanuman-chibi": 0.85, "hanuman-giant": 1.6, kumbhakarna: 1.8, "dream-frankenstein": 1.5,   // Kumbhakarna: boss scale (Mala, 2026-10-23), on one tile; Dream Frankenstein one tile, 1.5x taller (R-20261110-03)   // Mala's map-scale rulings: heroic a bit larger, giant larger; the monkey reads small
    "commune-monkeypod": 3, "commune-koa": 3, "commune-ohia": 3, "commune-wiliwili": 3, "commune-rainbowShower": 3, "commune-ulu": 3, "commune-loulu": 3,
    "commune-passionflower": 1.8, "commune-puya": 1.8,
    "commune-banyan": 3, "commune-bristlecone": 3, "commune-kukui": 3,
    "commune-bamboo": 2.2, "commune-birdOfParadise": 2.2,
    treant: 2.2,   // the shared treant fallback (a communed plant with no art of its own, e.g. Kiawe, and a risen treeant): bigger, between the shrub 1.8 and the tree 3 forms (Mala, 2026-11-03: "make it bigger")
    "commune-hibiscus": 1.8, "commune-plumbago": 1.8, "commune-mockOrange": 1.8, "commune-indianHawthorn": 1.8, "commune-naupaka": 1.8, "commune-ti": 1.8, "commune-ohelo": 1.8, "commune-ukiuki": 1.8, "commune-pitcherPlant": 1.8, "commune-cactusGuard": 1.8, "commune-cactusWar": 1.8, "commune-mangrove": 1.8,
    "commune-monstera": 1.4, "commune-cobraLily": 1.4, "commune-venusFlytrap": 1.4,
    "commune-akulikuli": 1.1, "commune-sundew": 1.1, "commune-nativeFern": 1.1,
    "aziza-tenant": 1, aziza: 1.2,   // her spectral form is the taller one (R-20261115-31)
    raven: 0.25, "raven-flying": 0.38, "cat-owl": 0.5, "magical-slug": 0.5, "monkey-companion": 0.5, cryptobiosphere: 1.9, kaipo: 0.6, "golden-stag": 0.95, "maricha-deer": 0.9 };   // FW1: the three cuts are small, world height 0.5 (size.json / size-record.json)   // Raven K2: tiny, world height 0.25 of a person (Mala, 2026-10-31); pinned equal to sprites/raven/size.json; the flying set stands 1.5 times as tall with its wings up (373 px to 246), so 0.38 draws the same body
  for (const look of C?.characters?.arantxa?.variants || []) { SPRITE_DIR[look] ||= look; SPRITE[look] ||= SPRITE.arantxa; }   // Arantxa's gowns (seeded per battle in the engine)
  // Everyone keeps their standing scale when they fall, like every other pose (Mala, 2026-12-25, R-20261225-71). It was .23 of a tile high for all, which
  // shrank a fighter with a plume or smoke above the body and stretched one lying flat.
  const DOWNED_SCALE = { thief: .6, magistrate: .6 };   // their downed pictures were drawn larger than their standing ones
  // Anyone whose fallen picture is only a copy of the standing one goes here and stays low, so nobody takes the fallen for the living. Empty since the last five got
  // their own fallen pictures (2026-12-25). (The King isn't one: he falls as a golden statue; Mala, R-20261225-103.)
  const DOWNED_STANDS = new Set();
  // The height to draw, in tile widths. ratio: the downed picture's height over the standing one's, or 0 before the standing one has loaded.
  const downedHeight = (key, ratio) => { const folder = SPRITE_DIR[key] || key; return !ratio || DOWNED_STANDS.has(folder) ? .23 : .568 * ratio * (DOWNED_SCALE[folder] || 1); };
  const SPRITE_POSES = Object.fromEntries([...new Set(Object.values(SPRITE_DIR))].map((folder) => [folder, PLAYER_POSES]));
  for (const folder of ["dragon-boss", "oni-boss", "kaiju-boss", "sealedr3", "sealednext"]) SPRITE_POSES[folder] = ["idle", "walk", "cast", "block", "punch", "enraged", "knocked-out"];
  for (const folder of ["golden-stag", "maricha-deer"]) SPRITE_POSES[folder] = ["idle", "walk"];   // a lure that never attacks: these and the recoil are all the drawings there are
  SPRITE_POSES["investment-ledger"] = ["idle", "accumulation", "compounding", "mature", "contested", "damaged"];
  SPRITE_SCALE["ancestral-fox"] = 0.5;   // Ancestral Fox (loop 1a2971b7417): pinned to web/combat/sprites/ancestral-fox/size.json world_height 0.5 (FW1 precedent)
  SPRITE_SCALE["investment-ledger"] = .5;
  SPRITE_SCALE.homunculus = 0.9;   // Mala, R-20261127-01; its size-record.json says the same
  SPRITE_POSES["gold-form"] = ["idle", "walk", "cast", "block", "punch", "knocked-out", "knee", "hurt", "infatuated", "aura"];   // knight condition poses
  const SPRITE_FACES_RIGHT = Object.fromEntries(Object.keys(SPRITE_DIR).map((sprite) => [sprite, sprite === "warden" || sprite === "agi"]));
  SPRITE_FACES_RIGHT.greedigut = true;
  SPRITE_FACES_RIGHT.cryptobiosphere = true;
  SPRITE_FACES_RIGHT["aziza-tenant"] = true; SPRITE_FACES_RIGHT.kaipo = true;
  SPRITE_FACES_RIGHT["ancestral-fox"] = true;   // Ancestral Fox (loop 1a2971b7417): all six sheets face right (eye-checked 2026-12-20; one drawing replicated per pose)
  SPRITE_FACES_RIGHT["golden-stag"] = SPRITE_FACES_RIGHT["maricha-deer"] = true;   // looked at on the sheet: idle, walk and the recoil all head right, and the recoil rears away to the left, from a foe on the right (golden-stag recoil mirrored, loop 1a2754b8c5a)
  SPRITE_FACES_RIGHT.triumvirate_hero = true;   // trio T3a: claude-triumvirate-cut's directional poses face right as drawn (its NOTE, Facing)   // Exile G1: claude-greedigut-cut, casts mirrored to face right with the rest (R-20261116-11)
  SPRITE_FACES_RIGHT["auditor-goblin"]=true; SPRITE_FACES_RIGHT.auditor_goblin=true;   // goblin W2 rev 1 (Bulwark IN stage return, item 3): the character key draws the same right-facing sheet
  SPRITE_FACES_RIGHT["magenta-trickster"]=true; SPRITE_FACES_RIGHT.magenta_trickster=true;   // Magenta Trickster MT1: consume cursor-magenta-trickster-cut
  for (const key of ["treasure-hunter", "treasure_hunter", "golden-relic-hunter"]) SPRITE_FACES_RIGHT[key] = true;   // Treasure Hunter TH1: both sheets face right (eye-checked at the 1.3.568 merge, Gangway IN; tools/check-sprite-facing.mjs VERIFIED)
  for (const key of CARD_FAMILIARS) { SPRITE_FACES_RIGHT[key] = true; SPRITE[key] ||= "#e9a23b"; }   // the sheets draw them facing right (unreviewed: the Cutter's NOTE)
  for (const key of ["ducks", "kraken", "moa", "nettle-caterpillar", "termites", "feral-pig", "porgy", "pariah-dog", "wild-chicken", "bengal-tiger"]) SPRITE_FACES_RIGHT[key] = true;   // loop#1a2a065b07f: all ten wild sheets face right — first five eye-checked 2026-12-23 (kraken is front-view, drawn as cut, Archbishop precedent), second five eye-checked by Bightline EX on idle+walk (exam-bightline/sheets.png, return 1a2a0cbe7f9); porgy punch is drawn left, which the row cannot change. tools/check-sprite-facing.mjs VERIFIED
  for (const sprite of [...SUMMON_SPRITES,...TRUE_FORM_SPRITES,...MAX_SPRITES,"mitsuko-true-form"]) SPRITE_FACES_RIGHT[sprite] = true;
  for (const sprite of ["cat-owl", "magical-slug", "monkey-companion"]) SPRITE_FACES_RIGHT[sprite] = true;   // FW1: the cut NOTEs: directional poses face right, dodge and knockback left
  SPRITE_FACES_RIGHT["dream-frankenstein"] = true;   // the 1.3.561 re-cut (cursor-frankenstein-recut) faces right; eye-checked at the ship (Bowline IN)
  SPRITE_FACES_RIGHT["instar-imago"] = true;   // Character Archive 1a21b032f85: punch strikes right, walk strides right, cast is frontal (eye-checked against the sheet; facing guess ratio 1.86)
  SPRITE_FACES_RIGHT["modern-artist"]=true; SPRITE_FACES_RIGHT["field-botanist"]=true; SPRITE_FACES_RIGHT["chef"]=true;   // chef directionals face right (Berry CU facing call, 2026-10-30)
  SPRITE_FACES_RIGHT.fighting_coach=true; SPRITE_FACES_RIGHT.hypebeast=true; SPRITE_FACES_RIGHT.anime_duelist=true; SPRITE_FACES_RIGHT["anime-duelist"]=true;   // AD1a: sheet strides right (cursor-anime-duelist-cut NOTE, Facing)
  SPRITE_FACES_RIGHT.archivist=true;SPRITE_FACES_RIGHT["archivist-kaiba"]=true;
  SPRITE_FACES_RIGHT["neo-warden"]=true;
  SPRITE_FACES_RIGHT["neo-warden-dragon"]=true; SPRITE_FACES_RIGHT["neo-warden-cyberpunk"]=true; SPRITE_FACES_RIGHT["neo-warden-purple-neon"]=true;   // learned forms: the Warden's Dragon-blooded and Founder Mode sheets (2026-10-17); purple-neon alt (2026-10-23, walk mirrored at import)
  SPRITE_FACES_RIGHT["hooded-cyber-rogue"]=true; SPRITE_FACES_RIGHT["child-of-the-future"]=true;   // Longtermism (2026-10-22): cutter-verified right; the ninja reads left (default)
  SPRITE_DIR["neo-warden-cyborg"]="neo-warden-cyborg"; SPRITE["neo-warden-cyborg"]=SPRITE.warden; SPRITE_FACES_RIGHT["neo-warden-cyborg"]=true; SPRITE_FACES_RIGHT["gaia-form"]=true;   // the Brain Chip's form (docs/brain-chip.md) and One With Nature: new Cybernetic and Nature-Tech art (Muse cuts, 2026-10-26) aims right in every attack pose
  SPRITE_DIR["somatic-colossus"]="somatic-colossus"; SPRITE["somatic-colossus"]="#6f9a3c"; SPRITE_FACES_RIGHT["somatic-colossus"]=true; SPRITE_SCALE["somatic-colossus"]=2;   // the Somatic Colossus (engine/colossus.js): twice the Warden, as its size-record.json says; every pose looked at, faces right
  // Story Mode's six people (claude-story-people-cut), and the fifth's second look: sizes from their size-record.json; every pose looked at, all face right.
  for (const [id, color, scale] of [["civilian-1", "#8fb8c9", 0.98], ["civilian-2", "#b4b7bf", 1.04], ["civilian-3", "#7fb0d6", 1.02], ["civilian-4", "#d19a78", 0.9],
    ["civilian-5", "#b9a3c9", 0.98], ["civilian-5b", "#b9a3c9", 0.98], ["civilian-6", "#93a4dc", 1]]) { SPRITE_DIR[id] = id; SPRITE[id] = color; SPRITE_FACES_RIGHT[id] = true; SPRITE_SCALE[id] = scale; }
  for (const [id, color, scale] of [["giant-mech", "#3fa7a0", 2], ["mech-pilot", "#e9edf2", 1]]) { SPRITE_DIR[id] = id; SPRITE[id] = color; SPRITE_FACES_RIGHT[id] = true; if (scale > 1) SPRITE_SCALE[id] = scale; }   // the Titan-Slayer Mech and its pilot
  SPRITE_FACES_RIGHT.dream_customer = true;
  SPRITE_FACES_RIGHT.customer = true;
  for(const key of ["rapper","musician","bard"]) {SPRITE_FACES_RIGHT[key]=true;SPRITE[key]="#cf9ddd";}
  SPRITE_FACES_RIGHT.president = true;
  SPRITE_FACES_RIGHT.mycologist = true;   // magenta-keyed sheet faces right (Muse-2, 2026-10-14)
  SPRITE_FACES_RIGHT.explorer = true;   // navy-keyed sheet strides right (Muse-2, 2026-10-14)
  SPRITE_FACES_RIGHT.christmasVillain = SPRITE_FACES_RIGHT["christmas-villains-daughter"] = SPRITE_FACES_RIGHT["special-ops-officer"] = true;   // grok-christmas-pair-cut: both sheets walk, punch and cast to the right
  SPRITE_FACES_RIGHT.tallyman = true;   // final art (staged-art/tallyman-review, Lantern 2026-10-18): walk, punch, enraged face right (cast mirrored to match), the rest face front
  SPRITE_FACES_RIGHT.sealednext = true;
  SPRITE_FACES_RIGHT.sealedr3 = true;
  SPRITE_FACES_RIGHT.esker = true;   // gray-keyed sheet faces right, verified pose by pose (muse, 2026-10-14)
  SPRITE_FACES_RIGHT.odysseus = true;
  for (const key of ["goethe", "goethe-true-form", "goethe-ascended"]) SPRITE_FACES_RIGHT[key] = true;   // Goethe hot-build: cutter-verified right-facing (Muse-2, 2026-10-27); sprite review by Pantry, landed 1.3.468
  for (const key of ["roman-emperor", "greek-hero"]) SPRITE_FACES_RIGHT[key] = true;   // Roman Emperor S1: cutter-verified right-facing sheets (Kerf CU; knockback/dodge notes in each cut NOTE)
  SPRITE_FACES_RIGHT.dragon = true;
  SPRITE_FACES_RIGHT.kaiju = true;
  SPRITE_FACES_RIGHT.arantxa = true;
  for (const look of C?.characters?.arantxa?.variants || []) SPRITE_FACES_RIGHT[look] = true;
  // Class-pack sheets are drawn facing right, the same contract as the Warden. (The defective machine was kept left-facing here; its punch reaches right, so it is registered below.)
  for (const sprite of ["knight", "pharaoh", "daedalus", "samurai", "gemini", "wizard", "jujutsu-sorcerer", "super-hero", "super-heroine", "super-villain", "teleporter", "mutant-boar", "boarman", "anime-protagonist", "mma-fighter", "kickboxer", "fighting-coach", "detective", "maid"]) SPRITE_FACES_RIGHT[sprite] = true;
  for (const sprite of ["general", "bastet", "cyph", "barbarian", "paladin", "clockwork", "rogue", "medusa", "cleric", "steam_walker", "ornithopter", "engineer"]) SPRITE_FACES_RIGHT[sprite] = true;   // Grok sheets: face right
  SPRITE.paladin = "#e3d5a8";   // oath-gold silhouette until the sheet loads
  for (const sprite of ["manavu-anti-gravity-soldier", "manavu-anti-gravity-blue", "manavu-future-warrior-crimson-reptilian", "manavu-future-warrior-white-jacket-gunner", "manavu-space-admin-bronze-hooded", "manavu-space-admin-crimson-horned", "orgonite_trooper", "leviathan_suit", "scale_firmware", "white_jacket_gunner", "bronze_admin", "horned_suit"]) SPRITE_FACES_RIGHT[sprite] = true;   // Manavu Posterity suits: eye-checked at landing (Capstan IN, 2026-11-08, 1.3.546): idle and punch of all six face right, the leviathan too though the checker guesses it left; tools/check-sprite-facing.mjs VERIFIED
  // The Paladin's default art is the Crusader cut (Mala, 2026-11-01: "the paladin sprite default is the newer one"); the October art stays as the Oathbound outfit.
  SPRITE["paladin-crusader"] = SPRITE.paladin; SPRITE_FACES_RIGHT["paladin-crusader"] = true;
  SPRITE.clockwork = "#c9a86a";   // brass silhouette until the sheet loads
  SPRITE.rogue = "#7d8c5c";   // cutpurse-moss silhouette until the sheet loads
  SPRITE.medusa = "#6fbf7a";   // roster-art tint: serpent-green silhouette until the sheet loads
  SPRITE.cleric = "#dfe8f5";   // sanctuary-lamp white-blue silhouette until the sheet loads
  SPRITE.steam_walker = "#d4783a";   // boiler-orange silhouette until the sheet loads (roster-art tint)
  SPRITE.ornithopter = "#93b8d4";   // blueprint-blue silhouette until the sheet loads
  SPRITE.engineer = "#d08c3a";   // safety-orange silhouette until the sheet loads
  SPRITE.origamist = "#9fb8d8";   // folded-paper blue silhouette until the sheet loads
  SPRITE_FACES_RIGHT["actor-m"] = SPRITE_FACES_RIGHT["actor-f"] = true;   // both sheets face right in every pose
  SPRITE["actor-m"] = SPRITE["actor-f"] = SPRITE.actor;
  for (const sprite of ["mycologist", "hacker", "sailor", "astronaut", "ritual-chanter", "mangaka", "aviator-hero", "jiang-qing", "android-maker", "origamist", "starfarer", "pioneer"]) SPRITE_FACES_RIGHT[sprite] = true;   // class-sprint sheets face right (SHEETS rows)
  Object.assign(SPRITE, { mycologist: "#b48ac9", hacker: "#7de08a", sailor: "#5aa7d6", astronaut: "#b9c8e8", "ritual-chanter": "#d6b25a", mangaka: "#8a8f9a", "android-maker": "#e08ab0", origamist: "#f2d38a" });
  for (const sprite of ["celestial_priestess", "cyanotype_artist"]) SPRITE_FACES_RIGHT[sprite] = true;   // hot-build wave-1 sheets strike right
  Object.assign(SPRITE, { fbi_agent: "#9be15a", telekinetic_hero: "#5a8ee6", deepsea_warrior: "#3c6fd6", black_armor: "#2e3138", oni_yokozuna: "#c7473a", black_swan_warrior: "#1f1d24", forest_spirit: "#6fae4a", neon_dj: "#e05ad0", cloaked_drifter: "#7d8a86", neon_idol: "#b45ae6", jpop_idol: "#e88ab6", mao_zedong: "#7b8796", ember_judge: "#d9732e", devouring_mother: "#e8c9d6", tactical_operative: "#5b5a3e" });   // this wave's art faces right (every pose looked at, Burr CU, 2026-12-24)
  Object.assign(SPRITE, { celestial_priestess: "#cfd8ff", cyanotype_artist: "#5a86d6", new_oni: "#c7584a", artemesia: "#d6a94f", celest_crystal: "#9fd8e8", cuban_rooster: "#d67a4f" });
  for (const sprite of ["shaman", "hedge_witch", "robot_mechanic"]) SPRITE_FACES_RIGHT[sprite] = true;   // wave-2 sheets strike right
  SPRITE["feathered-shaman"] = SPRITE.shaman; SPRITE_FACES_RIGHT["feathered-shaman"] = true;   // the Shaman's Feathered look (Mala, 2026-11-11)
  SPRITE_FACES_RIGHT.frogan = false;   // the manticore's blade sweeps left
  Object.assign(SPRITE, { frogan: "#6ab86a", shaman: "#7a6fd0", hedge_witch: "#4f8f4f", robot_mechanic: "#d08a3e" });
  for (const sprite of ["storm_mage", "tree_spirit", "disheveled_politician", "astral_security", "mesoamerican_priestess", "celestial_astral", "moonflower", "archivist_elf", "bard_elf", "lying_lawyer"]) SPRITE_FACES_RIGHT[sprite] = true;   // hot builds wave 4 (2026-10-23): all strike right; left-facing idles/walks/dodges mirrored at import
  for (const sprite of ["hanuman", "hanuman-chibi", "hanuman-giant", "jambavan", "rama", "lakshmana", "sita", "ravana", "kumbhakarna", "shadow-archer", "mandodari", "surpanakha", "jatayu"]) SPRITE_FACES_RIGHT[sprite] = true;   // Kumbhakarna: the attack faces right at full size (qa/repeats.md #18)   // Jambavan: checked at full size, all strike right   // Hanuman: all three cuts strike right (Codex's cut notes)
  Object.assign(SPRITE, { "treasure-hunter": "#b8892b", "golden-relic-hunter": "#e6c200", "auditor-goblin":"#739667", auditor_goblin:"#739667", "magenta-trickster":"#d040a0", magenta_trickster:"#d040a0", hanuman: "#e0a23a", "hanuman-chibi": "#e0a23a", "hanuman-giant": "#e0a23a", jambavan: "#8a5a3a", rama: "#3e6fb0", lakshmana: "#c08a2e", sita: "#d4607a", hypnotist: "#6a3aa0", ravana: "#7a2e3a", kumbhakarna: "#5a3a2a", "shadow-archer": "#5a2a6a", mandodari: "#7a4ab0", surpanakha: "#b04a6a", jatayu: "#a8743a" });
  Object.assign(SPRITE, { storm_mage: "#8a7ae0", tree_spirit: "#5d8a48", disheveled_politician: "#5a6e8a", astral_security: "#8676f2", mesoamerican_priestess: "#c9753a", celestial_astral: "#b9a7e8", moonflower: "#e8e4f0", archivist_elf: "#6a5a9e", bard_elf: "#9d7bd8", lying_lawyer: "#3e5a8a" });
  Object.assign(SPRITE, { bard_artificer: "#c9a227", big_game_hunter: "#6b7f4e", burlesque_dancer: "#d44d7a", clown: "#e05a3a", mma_fighter_alternate: "#4a4a52", hermes: "#7ab8e0", kaikeyi: "#8e3b5c",
    "bard-artificer": "#c9a227", "big-game-hunter": "#6b7f4e", "burlesque-dancer": "#d44d7a", "mma-fighter-alternate": "#4a4a52", gladiatrix: "#b8863b", "catgirl-gladiatrix": "#b8863b" });   // fighter hot-builds wave 6 (Muse Berry BD, 2026-10-29); kebab keys RETURN-2 T-1
  SPRITE_FACES_RIGHT["big-game-hunter"] = SPRITE_FACES_RIGHT.big_game_hunter = true;   // wave 6: eye-checked right 2026-10-29 (idle frontal, punch + cast strike right; qa-evidence/hunter-facing.txt) + tools/check-sprite-facing.mjs VERIFIED; the rest default left until reviewed
  Object.assign(SPRITE, { cactusguard: "#4e7f3a", cactuswar: "#6a3a6e", pixel_treant: "#3a6e4e" });   // warrior hot-builds wave 6 (Muse Berry BD, 2026-10-29)
  for (const sprite of ["seedkeeper", "memorialist", "pearl_diver", "ferryman"]) SPRITE_FACES_RIGHT[sprite] = true;   // hot builds wave 5 (2026-10-24): eye-checked right on live files, zero mirrors; politician punch re-mirrored (wave 4 shipped it left)
  SPRITE_FACES_RIGHT["hot-pot-berserker"] = SPRITE_FACES_RIGHT.hot_pot_berserker = true;   // cut 2026-10-25 (staged-art/hot-pot-berserker-review): every pose faces right
  Object.assign(SPRITE, { "hot-pot-berserker": "#b5482f", chef: "#e4ded2", seedkeeper: "#d98a3a", memorialist: "#5a7a5a", pearl_diver: "#bfe3dd", ferryman: "#c9a959" });
  for (const key of ["tofu-yokai", "tofu-archer", "tofu-warden"]) SPRITE_FACES_RIGHT[key] = true;   // eye-checked pose by pose against the source sheets, 2026-11-08 (tools/check-sprite-facing.mjs VERIFIED)
  Object.assign(SPRITE, { "tofu-yokai": "#c98f4a", "tofu-archer": "#f0d9a8", "tofu-warden": "#e89aa6" });   // straw hat, gold-on-cream and pink kimono: the silhouette tint until the sheet loads
  SPRITE_FACES_RIGHT["brood-mite"] = true; SPRITE["brood-mite"] = "#7d8a3a";   // idle, walk, punch, cast and block face right, dodge and knockback recoil left (eye-checked 2026-11-08; six files were mirrored at the cut on Mala's 2026-11-01 ruling)
  Object.assign(SPRITE, { orgonite_trooper: "#c4a35a", leviathan_suit: "#3a6ea8", scale_firmware: "#a33a3a", white_jacket_gunner: "#e8e4dc", bronze_admin: "#b07a3a", horned_suit: "#8a2e3a",
    "manavu-anti-gravity-soldier": "#c4a35a", "manavu-anti-gravity-blue": "#3a6ea8", "manavu-future-warrior-crimson-reptilian": "#a33a3a", "manavu-future-warrior-white-jacket-gunner": "#e8e4dc", "manavu-space-admin-bronze-hooded": "#b07a3a", "manavu-space-admin-crimson-horned": "#8a2e3a" });   // Posterity suits (Mala, 2026-11-04); facing unreviewed, default left until eye-checked
  // Dream monsters are drawn under two keys, the full path ("combat/sprites/dream-<key>") and the plain folder name. All seven sheets face right (looked at pose by pose, Spokeshave CU, 2026-12-25; the 2026-10-15 note said left, and they fought with their backs turned).
  for (const m of ["frankenstein", "ghost", "mummy", "skeleton", "vampire", "werewolf", "zombie"]) SPRITE_FACES_RIGHT[`combat/sprites/dream-${m}`] = SPRITE_FACES_RIGHT[`dream-${m}`] = true;
  // Right-facing art that fell through to the left-facing default (Mala, 2026-10-17: Special Agent Grey shot away from
  // Genghis Khan). Found by tools/check-sprite-facing.mjs and checked by eye on contact sheets.
  for (const sprite of ["visitor-grey", "visitor-scientist", "warden-symbiote", "black_armor", "cloaked_drifter", "fbi_agent", "forest_spirit",
    "ember_judge", "defective-machine", "director", "doctor", "gaia", "gaia-accord", "gaia-wounded", "kaiba", "oil-billionaire", "tech-billionaire",
    "oni", "emissary", "tallyman", "dream_hound", "dream_salt", "dream_witness"]) SPRITE_FACES_RIGHT[sprite] = true;
  SPRITE_FACES_RIGHT.deepsea_warrior = true;   // art strikes right in all 10 poses (muse eye-check 2026-10-19, contact sheet); registry default false drew it unflipped, facing away in battle.
  SPRITE_FACES_RIGHT.black_swan_warrior = true;   // every pose faces right on the sheet (2026-12-23 recut, looked at pose by pose, Riffler CU); it was drawn facing away
  SPRITE_FACES_RIGHT.jpop_idol = true;   // every pose faces right on the sheet (2026-12-23 recut, looked at pose by pose, Riffler CU); it was drawn facing away
  SPRITE_FACES_RIGHT.tactical_operative = true;   // every pose faces right on the sheet (2026-12-23 recut, looked at pose by pose, Riffler CU); it was drawn facing away
  SPRITE_FACES_RIGHT["monkey-king"] = true;   // every pose faces right on the sheet (2026-12-23 recut, looked at pose by pose, Riffler CU); it was drawn facing away
  SPRITE_FACES_RIGHT.neon_idol = true;   // every pose of the 2026-12-23 recut faces right and the recoil leans left (looked at pose by pose, Riffler CU; seen in play by Bightline EX); the default drew the Neon Idol facing away
  for (const sprite of ["magistrate", "kaikeyi", "hermes", "control", "sasquatch", "cactusguard", "cactuswar", "pixel_treant", "burlesque_dancer", "burlesque-dancer", "mma_fighter_alternate", "mma-fighter-alternate", "gladiatrix", "catgirl-gladiatrix", "treeant-bristlecone", "remora-adventurer", "teal-eel", "greek_hero", "greek-warden"]) SPRITE_FACES_RIGHT[sprite] = true;   // eye-checked right on contact sheets (Marlin BD, 2026-11-07; Mala: the Magistrate idled facing away in combat)
  // Drawn facing right but left on the faces-left default, so they fought with their backs turned (Mala on the Devouring Mother, 2026-12-24, R-20261224-36; the rest looked at pose by pose the same day, Burr CU).
  for (const sprite of ["devouring_mother", "telekinetic_hero", "neon_dj", "mao_zedong", "oni_yokozuna", "new_oni", "artemesia", "bard_artificer", "bard-artificer", "cuban_rooster", "cuban-rooster", "freemason", "hypnotist", "instar-larva", "instar-pupa", "martial-artist", "martial-artist-ascended", "visitor-ship", "treeant-banyan"]) SPRITE_FACES_RIGHT[sprite] = true;
  function shouldFlipSprite(sprite, targetIsRight) {
    return (SPRITE_FACES_RIGHT[sprite] ?? true) !== targetIsRight;
  }
  // Event cards (Mala, 2026-10-16): the log moves too fast to read in a fast fight, so arrivals,
  // Gaia, ritual turns and the dream closing get cutscene cards with the unit's sprite. UI-only:
  // sims never see them. Reuses the farewell renderer (title + sprite + line).
  // ctx = { heard } (S1, Communion cutscenes): when given, a commune on a human-side ally plays a FIELD NOTE card (an opener and one
  // true fact about the plant) and a wrong answer plays a one-beat sulk. Without ctx the function returns exactly what it did before.
  function eventScenes(after, entries = [], ctx = null) {
    const out = [];
    for (const e of entries) {
      const unit = after?.actors?.[e.actor]; if (!unit) continue;
      const card = (name, line, said) => ({ kind: "farewell", unit: { ...unit }, name, said, line,   // said: whose words (a name), false for narration, which the battle log has
        pose: "idle", timeline: { doubt: 300, turn: 850 }, ms: TEXT_SCENE_MS });
      if (ctx && PF && CM && (e.kind === "commune" || e.kind === "communeField" || e.kind === "communeFail")) { const fn = root.ConceptCombatUiSpritesDeps?.fieldNoteCard || (typeof fieldNoteCard === "function" ? fieldNoteCard : null); const fc = fn && fn(after, e, unit, ctx); if (fc) out.push(fc); continue; }
      if (e.kind === "arrival") out.push(card(`${unit.name} arrives`, unit.side === "player" ? "I'm here to help!" : unit.side === "enemy" ? "Another enemy takes the field." : "A neutral party walks in.", unit.side === "player" ? unit.name : false));
      else if (e.kind === "gaiaSummon") out.push(card("Gaia Will Have Her Revenge", e.text, false));
      else if (e.kind === "ritual" && e.started) { const m = after?.wild?.find((w) => w.id === e.target) || after?.actors?.[e.target];
        out.push(card(`${unit.name} binds ${m ? (m.name || m.kind) : "the beast"}`, (e.why || [])[0] || e.text, false)); }
      else if (e.kind === "ritual" && e.ended) out.push(card(e.ended === "broken" || e.ended === "moved" ? "Ritual Broken" : "Ritual Fizzles", e.text, false));
      else if (e.kind === "ritual" && e.captured) out.push(card("Bead Made", `${e.text} ${(e.why || [])[0] || ""}`.trim(), false));
      else if (e.kind === "fieldClose" && e.field === "dreamSpace") out.push(card("The Dream Closes", e.text, false));
      else if (e.kind === "stateScene") out.push(card(e.title, e.line, e.said || false));   // States: a { scene } effect (Hanuman remembers)
      else if (e.kind === "vow" && e.breach) {
        const vowName = e.vow || "vow", price = e.price || "";
        out.push({ kind: "farewell", unit: { ...unit }, name: `${unit.name} broke ${vowName}. ${price}.`, said: false, line: `${unit.name} broke ${vowName}. ${price}.`, pose: "idle", timeline: { doubt: 300, turn: 850 }, ms: TEXT_SCENE_MS, breach: true, label: "VOW BROKEN" });
        for (const w of Object.values(after.actors || {})) {
          if (!w || w.id === unit.id || w.defeated) continue;
          const attitude = w.side === unit.side ? "upset" : "stressed";
          out.push({ kind: "farewell", unit: { ...w }, name: w.name, said: false, line: `${w.name} looks away.`, pose: "idle", timeline: { doubt: 300, turn: 850 }, ms: TEXT_SCENE_MS, attitude, witness: true, label: "WITNESS" });
        }
      }
    }
    return out;
  }
  // Face portraits for whoever is speaking (sprites/<folder>/face-<expression>.png; docs/conversational-cast.md).
  // faceFile falls back from the asked expression to neutral, then to null: the caller shows the battle sprite instead,
  // never someone else's face.
  const FACE_ART = { "auditor-goblin":["neutral","happy","angry","sad","surprised"], "magenta-trickster":["neutral","happy","angry","sad","surprised"], "arantxa-leisure":["neutral","happy","angry","sad","surprised"], "paladin-crusader":["neutral","happy","angry","sad","surprised"], raven:["neutral","happy","angry","sad","surprised"], "ember-moth":["neutral","happy","angry","sad","surprised"], "hedge-sprite":["neutral","happy","angry","sad","surprised"], "gatepost-sentry":["neutral","happy","angry","sad","surprised"], "stone-warden":["neutral","happy","angry","sad","surprised"], "pair-of-lanterns":["neutral","happy","angry","sad","surprised"], "long-memory":["neutral","happy","angry","sad","surprised"], chef:["neutral","happy","angry","sad","surprised"], control:["neutral","happy","angry","sad","surprised"], hanuman:["neutral","happy","angry","sad","surprised"], "hanuman-chibi":["neutral","happy","angry","sad","surprised"], "hanuman-giant":["neutral","happy","angry","sad","surprised"], jambavan:["neutral","happy","angry","sad","surprised"], rama:["neutral","happy","angry","sad","surprised"], lakshmana:["neutral","happy","angry","sad","surprised"], sita:["neutral","happy","angry","sad","surprised"], ravana:["neutral","happy","angry","sad","surprised"], kumbhakarna:["neutral","happy","angry","sad","surprised"], "dream-frankenstein":["neutral","happy","angry","sad","surprised"], "shadow-archer":["neutral","happy","angry","sad","surprised"], mandodari:["neutral","happy","angry","sad","surprised"], surpanakha:["neutral","happy","angry","sad","surprised"], jatayu:["neutral","happy","angry","sad","surprised"], pioneer:["neutral","happy","angry","sad","surprised"], starfarer:["neutral","happy","angry","sad","surprised"], freemason: ["neutral", "speaking", "thinking", "amused", "angry", "tired", "determined"], salmacis: ["neutral", "happy", "determined", "sad", "surprised"], haliphron:["neutral","happy","angry","sad","surprised"], "mech-jellyfish":["neutral","happy","angry","sad","surprised"], hypnotist:["neutral","happy","angry","sad","surprised"], "treasure-hunter":["neutral","happy","angry","sad","surprised"], "golden-relic-hunter":["neutral","happy","angry","sad","surprised"], "sammu-nikitti":["neutral","happy","angry","sad","surprised"] };   // hypnotist: registered at merge (Capstan IN, 1.3.546; hotbuilds W1a shipped the five faces without the FACE_ART row).   // haliphron + mech-jellyfish: R-20261106-04 art land (Bollard IN, 1.3.540); faces registered, nothing speaks as them until wired
  SPRITE_FACES_RIGHT.cosmos = SPRITE_FACES_RIGHT.supernova = SPRITE_FACES_RIGHT["malaman-teen"] = true;   // the three Invasion cuts (IV1)
  FACE_ART.cosmos = FACE_ART.supernova = FACE_ART["malaman-teen"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE.cosmos = "#6a4aa8"; SPRITE.supernova = "#f2c14e"; SPRITE["malaman-teen"] ||= "#3c8a4a";
  FACE_ART["christmas-villain"] = FACE_ART["christmas-villains-daughter"] = FACE_ART["special-ops-officer"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE.christmasVillain = "#2f4a35"; SPRITE["christmas-villains-daughter"] = "#b23a4a"; SPRITE["special-ops-officer"] = "#6f7a52";   // CVD1: the cut's portrait-<x>.png land as face-<x>.png
  // PP3: the two final pursuers, both drawn facing right.
  FACE_ART["navy-officer"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["navy-officer"] = true; SPRITE["navy-officer"] = "#465c8c";
  FACE_ART["orange-tech-fighter"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["orange-tech-fighter"] = true; SPRITE["orange-tech-fighter"] = "#ed8342";
  FACE_ART["heavy-duty-soldier"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["heavy-duty-soldier"] = true; SPRITE["heavy-duty-soldier"] = "#6b7a45";   // police pursuit PP2 lands claude-heavy-soldier-cut (it walks, points and swings to the right)
  FACE_ART["catgirl-gladiatrix"] = ["neutral", "happy", "angry", "sad", "surprised"];   // GL1: the cut's portrait-<x>.png land as face-<x>.png
  FACE_ART["living-toy"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["living-toy"] = true; SPRITE["living-toy"] = "#d98aa6";   // CVD1t: every pose faces right (claude-living-toy-cut)
  FACE_ART["raven-flying"] = ["neutral", "happy", "angry", "sad", "surprised"];   // Raven R5
  FACE_ART["anime-duelist"] = ["neutral","happy","angry","sad","surprised"];
  for (const k of ["marine_chemist", "marine-chemist"]) { SPRITE_DIR[k] = "marine-chemist"; SPRITE_FACES_RIGHT[k] = true; SPRITE[k] = "#3f8fb0"; } FACE_ART["marine-chemist"] = ["neutral", "happy", "angry", "sad", "surprised"];   // MC1 lands claude-marine-chemist-cut (its sheet faces right)
  for (const k of ["duck_goliath", "duck-goliath"]) SPRITE_FACES_RIGHT[k] = true; FACE_ART["duck-goliath"] = ["neutral", "happy", "angry", "sad", "surprised"];   // HG2 lands claude-duck-goliath-cut (its sheet faces right)
  FACE_ART["snail-knight"] = ["neutral","happy","angry","sad","surprised"]; SPRITE_FACES_RIGHT.snail_knight = true; SPRITE_FACES_RIGHT["snail-knight"] = true;   // muse-snail-knight-spec K1 lands claude-snail-knight-cut (R-20261201-27): faces landed as face-<x>.png, the sheet faces right   // AD1a consumes cursor-anime-duelist-cut (rework 1 FACE_ART row)
  FACE_ART["greek-warden"] = ["neutral", "happy", "angry", "sad", "surprised"];   // Greek Hero GH1: face-<x>.png cut from the original sheet (R-20261205-25)
  for (const key of ["tofu-yokai", "tofu-archer", "tofu-warden"]) FACE_ART[key] = ["neutral", "happy", "angry", "sad", "surprised"];   // the Tofu trio (claude-bestiary-art-spec B2): the same five portraits a bark shows from heads/
  for (const key of ["cat-owl", "magical-slug", "monkey-companion"]) FACE_ART[key] = ["neutral", "happy", "angry", "sad", "surprised"];   // FW1: cat-owl and slug cut as portrait-<x>.png (read through the portrait prefix below); the monkey heads/<x>.png moved to face-<x>.png at FW1, as brood-mite (a heads/ folder makes a cutscene speaker, tests/dialogue.test.mjs)
  for (const key of ["giant-mech", "mech-pilot"]) FACE_ART[key] = ["neutral", "happy", "angry", "sad", "surprised"];   // the Titan-Slayer Mech and its pilot (TM1): portrait-<x>.png, read through PORTRAIT_FILES
  FACE_ART["the-investor"] = ["neutral", "happy", "angry", "sad", "surprised"];
  SPRITE_FACES_RIGHT["the-investor"] = SPRITE_FACES_RIGHT.the_investor = true;
  // Aya Kisaragi (AK1; claude-silver-gunner-cut and claude-aya-kisaragi-cut in one folder): five faces from her battle sheet and ten of her own, sharing one neutral. FACE_ALIAS gives callers who ask
  // for a stock mood her own face for it. No SPRITE_SCALE: the board already gives every sheet one height, and the .75 her spec asks for stood her at a child's height beside the Warden (qa-evidence/aya-on-the-board.png).
  FACE_ART["aya-kisaragi"] = ["neutral", "happy", "angry", "sad", "surprised", "sweet-smile", "focused", "assessing", "protective-resolve", "controlled-anger", "quiet-concern", "tenderness-released", "burst-of-laughter", "relieved"];
  const FACE_ALIAS = { "aya-kisaragi": { speaking: "neutral", thinking: "assessing", happy: "sweet-smile", angry: "controlled-anger", sad: "quiet-concern" } };
  for (const k of ["aya-kisaragi", "aya_kisaragi"]) { SPRITE_DIR[k] = "aya-kisaragi"; SPRITE[k] = "#8f8aa3"; SPRITE_FACES_RIGHT[k] = true; }
  FACE_ART["arctic-guardian"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["arctic-guardian"] = SPRITE_FACES_RIGHT.arctic_guardian = true; SPRITE["arctic-guardian"] = SPRITE.arctic_guardian = "#6f9fc4";   // AG2: the sheet faces right (the cut mirrored cast-off to match, R-20261202-19); the cut's portrait-<x>.png land as face-<x>.png
  FACE_ART["dark-elf-warrior"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["dark-elf-warrior"] = SPRITE_FACES_RIGHT.dark_elf_warrior = true; SPRITE["dark-elf-warrior"] = SPRITE.dark_elf_warrior = "#7759a4";
  FACE_ART["brood-mite"] = ["neutral", "happy", "angry", "sad", "surprised"];   // the mite's five portraits were cut as portrait-<x>.png, a name nothing reads; face-<x>.png are the same files (claude-bestiary-art-spec B1-a)
  FACE_ART["feathered-shaman"] = ["neutral", "happy", "angry", "sad", "surprised"];   // the Shaman's Feathered look: the cut's portrait-<x>.png land as face-<x>.png (Mala, 2026-11-11)
  FACE_ART.bard = ["neutral", "happy", "angry", "sad", "surprised"];   // the Bard's faces (Mala approved the art, 2026-12-13): the cut's portrait-<x>.png land as face-<x>.png
  FACE_ART["aziza-tenant"] = FACE_ART.kaipo = ["neutral", "happy", "angry", "sad", "surprised"];   // Kaipo: the "angry" file is the sheet's Playful face
  FACE_ART.homunculus = ["neutral", "happy", "angry", "sad", "surprised"];
  FACE_ART.mosaic = ["neutral", "happy", "angry", "sad", "surprised"];   // Mosaic (T2a summon / Ordeal): five mood portraits
  for (const key of ["dream-werewolf", "dream-zombie"]) FACE_ART[key] = ["neutral", "angry", "sad", "surprised"];   // Mala's sheets, 2026-12-25. Neither has a happy face, so that one falls back to neutral; portrait-roar.png is spare
  FACE_ART["vesper"] = ["neutral", "happy", "angry", "sad", "surprised"]; SPRITE_FACES_RIGHT["vesper"] = true; SPRITE["vesper"] = "#8f0f1a";   // Vesper Vale MK1: the cut's portrait-<x>.png land as face-<x>.png; the sheet faces right; dress-red token fallback sampled from idle.png
  for (const key of ["mad-scientist", "smith"]) FACE_ART[key] = ["neutral", "happy", "angry", "sad", "surprised"];   // NPC faces S5 keepers (cursor-npc-faces-s5-cut): registered at merge (Bowsprit IN, 1.3.569); the keepers read them through keepers.js artPath
  // Hot-build cuts F1 (cursor-hotbuilds-cuts-spec): the Forum five (folders in SPRITE_DIR above). A colour for the token fallback; the five
  // faces (the cut's portrait-<x>.png land as face-<x>.png, as the brood mite's did).
  for (const [key, colour] of [["florence-oloo", "#2fb5a8"], ["chitinous-archbishop", "#d8c39a"], ["chitin-bishop", "#b76ad8"], ["creature-combat", "#b8553a"], ["eldritch", "#9a8fa0"]]) {
    SPRITE[key] = colour; FACE_ART[key] = ["neutral", "happy", "angry", "sad", "surprised"];
  }
  for (const key of ["florence-oloo", "chitinous-archbishop", "chitin-bishop", "eldritch"]) SPRITE_FACES_RIGHT[key] = true;   // eye-checked 2026-11-14 (Gunwale BD): these four face right
  SPRITE_FACES_RIGHT["creature-combat"] = false;   // Shardback's head and bite point left in idle, walk, punch and cast-off (the SPRITE_DIR default; said here so nobody "fixes" it)
  // Portraits in bubbles (R-20261223-10): these packages came with five faces that no list named, so no screen showed them.
  for (const key of ["aziza","bengal-tiger","botanical","cactusguard","cactuswar","cryptobiosphere","gaia-form","gambler","hermes","instar-imago","instar-larva","instar-pupa","kaikeyi","kraken","maid-vocational","manavu-anti-gravity-blue","manavu-anti-gravity-soldier","manavu-future-warrior-crimson-reptilian","manavu-future-warrior-white-jacket-gunner","manavu-space-admin-bronze-hooded","manavu-space-admin-crimson-horned","mitsuko","neo-warden-cyborg","neo-warden-nature","neo-warden-tallyman","oak","owl-observer","pariah-dog","pixel-treant","remora-adventurer","scarred-tomboy-warrior","talisman","teal-eel","tomboy-warrior","triumvirate_hero","wild-chicken"]) FACE_ART[key] ||= ["neutral", "happy", "angry", "sad", "surprised"];
  FACE_ART["monkey-king"] = ["neutral", "happy", "angry", "sad", "surprised"];   // Mala's sheet, 2026-12-25
  FACE_ART.pip ||= ["neutral"];   // its other four are named for the Bestiary keeper, not for these moods
  const asleepKaipo = (a) => a.companion?.key === "kaipo" && !!a.knockedOut;   // asleep where he curled up: still drawn, never as a body
  const PORTRAIT_FILES = new Set(["giant-mech", "mech-pilot", "mosaic", "homunculus", "aziza-tenant", "kaipo", "cat-owl", "magical-slug", "the-investor", "aziza", "bengal-tiger", "botanical", "cactusguard", "cactuswar", "cryptobiosphere", "gaia-form", "gambler", "hermes", "instar-imago", "instar-larva", "instar-pupa", "kaikeyi", "kraken", "maid-vocational", "manavu-anti-gravity-blue", "manavu-anti-gravity-soldier", "manavu-future-warrior-crimson-reptilian", "manavu-future-warrior-white-jacket-gunner", "manavu-space-admin-bronze-hooded", "manavu-space-admin-crimson-horned", "mitsuko", "neo-warden-cyborg", "neo-warden-nature", "neo-warden-tallyman", "oak", "owl-observer", "pariah-dog", "pip", "pixel-treant", "remora-adventurer", "scarred-tomboy-warrior", "talisman", "teal-eel", "tomboy-warrior", "triumvirate_hero", "wild-chicken"]);   // their faces are saved as portrait-<x>.png
  // Story Mode's six people (claude-story-people-cut). Only the sixth came with more moods; the rest always show neutral.
  for (const key of ["civilian-1", "civilian-2", "civilian-3", "civilian-4", "civilian-5", "civilian-5b", "civilian-6"]) { FACE_ART[key] = key === "civilian-6" ? ["neutral", "happy", "angry", "surprised"] : ["neutral"]; PORTRAIT_FILES.add(key); }
  { SPRITE_DIR["mannequin"] = "mannequin"; SPRITE["mannequin"] = "#cfa8d8"; SPRITE_FACES_RIGHT["mannequin"] = true; SPRITE_SCALE["mannequin"] = 1.04; }   // EB4 (the make-your-own person): size-record.json world_height 1.04, faces right like the six
  FACE_ART["mannequin"] = ["neutral", "determined", "hurt"]; PORTRAIT_FILES.add("mannequin");   // EB4: the cut's three portraits
  const faceFile = (sprite, expression = "neutral") => {
    if (sprite && sprite.startsWith("tsukumogami")) {   // Tsukumogami: every type shares the house mecha's five faces
      const has = ["neutral", "happy", "angry", "sad", "surprised"];
      const pick = has.includes(expression) ? expression : "neutral";
      return `combat/sprites/tsukumogami-faces/${pick}.png`;
    }
    const has = FACE_ART[sprite]; if (!has) return null;
    expression = FACE_ALIAS[sprite]?.[expression] || expression;
    const pick = has.includes(expression) ? expression : has.includes("neutral") ? "neutral" : null;
    if (!pick) return null;
    const prefix = PORTRAIT_FILES.has(sprite) ? "portrait" : "face";
    return `combat/sprites/${sprite}/${prefix}-${pick}.png`;
  };
  // R-20261220-42. Each extra sheet was cut at its own scale. The standing height
  // keeps a crouch low and a high kick high, including on the small Classic package.
  const moves = (folder, height, names) => names.split(" ").map(frame => ({ folder, frame, height }));
  const wardenStrikes = [
    ...moves("warden-capoeira", 285, "armada au-batido martelo meia-lua-de-frente rabo-de-arraia"),
    ...moves("warden-krav-maga", 322, "aggressive-entry elbow-strike knee-strike palm-strike parry-counter"),
    ...moves("warden-muay-thai", 303, "clinch-knee cross jab lead-elbow low-kick rear-elbow roundhouse-kick teep-kick")
  ];
  const wardenBlocks = moves("warden-stances", 242, "aikido bjj boxing capoeira filipino-kali jeet-kune-do judo karate krav-maga kung-fu muay-thai shaolin silat taekwondo wrestling");

  // An action's place in the committed tape survives redraws, a response and replay.
  // No animation clocks and no draw from the battle RNG. A grapple also routes to
  // punch, so only admit an actual Strike here.
  function isWardenSkin(key, unit) {
    return unit.character === "warden" && (key === "neo-warden" || key === "warden");
  }
  function wardenPose(key, slot, unit, seed, actions) {
    if (!isWardenSkin(key, unit)) return null;
    if (slot !== "punch" && slot !== "block") return null;
    const attack = slot === "punch";
    const index = actions.findLastIndex(a => a.actor === unit.id && (attack || a.type === "guard" || a.response === "guard" || C.abilities[a.ability]?.effect === "guard"));
    if (attack && actions[index]?.type !== "strike") return null;
    const set = attack ? wardenStrikes : wardenBlocks;
    const variant = root.ConceptCombatPoses.variant(slot, set.length, `${seed}:${unit.id}:${index}`);
    return set[variant === slot ? 0 : Number(variant.slice(slot.length + 1)) - 1];
  }
  // One portrait contract for arguments and conversations: never borrow another unit's face.
  function portraitSource(unit, expression="speaking") {
    const key=unit?.form?.golden?"gold-form":unit?.form?.formId==="one_with_nature"?"gaia-form":unit?.sprite || W?.data?.monsters?.[unit?.kind]?.sprite;
    const folder=SPRITE_DIR[key] || (key==="gaia-form"?key:null) || W?.data?.monsters?.[unit?.kind]?.sprite;
    const idle=folder?`combat/sprites/${folder}/idle.png`:null, face=faceFile(folder || key,expression);
    return {src:face || idle,idle,isFace:!!face,key};
  }
  // The square to show of a picture, as [left, top, side], when a small frame needs a head and shoulders (speech bubbles; Dialogue D3's talk box). A package with no face
  // art has its head measured in portrait-boxes.js; one that is not listed yet gets the top of the body.
  const PB = root.ConceptCombatPortraitBoxes || { boxes: {}, heads: {} };
  function headBox(folder, w, h) {
    const side = h >= w * .9 ? Math.min(w, h * .42) : h * .62;
    return PB.boxes[folder] || [(w - side) / 2, 0, side];
  }
  // The face a package has for a mood: its heads folder first (what a bark names), then its face files; null when it has neither.
  function moodFile(folder, mood) {
    const faces = PB.heads[folder], pick = faces && (faces.includes(mood) ? mood : faces.includes("neutral") ? "neutral" : null);
    return pick ? `combat/sprites/${folder}/heads/${pick}.png` : faceFile(folder, mood || "neutral");
  }
  // How tall the battle map draws a body, in ordinary fighters: its own scale, else the boss scale when it stands on more than one tile.
  const mapScale = (sprite, size) => SPRITE_SCALE[sprite] || ((size?.w || 1) > 1 || (size?.h || 1) > 1 ? BIG_UNIT_SCALE : 1);
  root.ConceptCombatUiSprites = { mapScale, SPRITE, TRUE_FORM_SPRITES, MAX_SPRITES, PLAYER_POSES, SPRITE_DIR, TREEANT_SPRITES, CARD_FAMILIARS, SUMMON_SPRITES, FOOT_DROP, BIG_UNIT_SCALE, SPRITE_SCALE, DOWNED_SCALE, DOWNED_STANDS, downedHeight, SPRITE_POSES, SPRITE_FACES_RIGHT, shouldFlipSprite, FACE_ART, asleepKaipo, faceFile, moodFile, headBox, portraitSource, trueFormSummary, eventScenes, isWardenSkin, wardenPose };
  // Keep any fieldNoteCard ui.js already registered (VM load is ui.js then parts). Do not replace the bag.
  root.ConceptCombatUiParts = { sprites: function install() { return {}; } };
})(typeof self !== "undefined" ? self : this);
