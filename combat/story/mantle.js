"use strict";
// The civilian is the story identity. The mantle still supplies the class and the battle rules.
// R-20261225-94, -95: one name pool for everyone. An alternate portrait is still the same person.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("../content.js").characters);
  else root.ConceptCombatMantle = factory(() => root.ConceptCombatContent?.characters || {});
})(typeof self !== "undefined" ? self : this, function (characters) {
  const PEOPLE = [
    { id: "civilian-1", art: "civilian-1", look: "Grey beard, faded aloha shirt" },
    { id: "civilian-2", art: "civilian-2", look: "Hoodie and headphones" },
    { id: "civilian-3", art: "civilian-3", look: "Nurse’s scrubs and field jacket" },
    { id: "civilian-4", art: "civilian-4", look: "Long braid and café apron" },
    { id: "civilian-5", art: "civilian-5", alternate: "civilian-5b", look: "Lilac hair, round glasses" },
    { id: "civilian-6", art: "civilian-6", look: "Moustache, blue hoodie and bat" },
    { id: "made", art: "mannequin", look: "Yourself — pick the hair, skin and clothes" },
  ];
  // EB4 (R-20261228-19): the make-your-own tones. Six fixed triples a band;
  // the skins run light to deep. Saved as triples so a later palette reorder
  // never changes a look someone already picked.
  const TONES = {
    skin: [[244, 215, 195], [232, 180, 140], [201, 142, 95], [156, 107, 67], [107, 66, 38], [61, 35, 20]],
    hair: [[42, 30, 20], [74, 46, 20], [122, 74, 30], [168, 50, 38], [217, 164, 65], [201, 201, 201]],
    clothes: [[62, 107, 140], [140, 62, 62], [185, 138, 46], [78, 122, 78], [107, 78, 140], [140, 140, 150]],
  };
  const defaultTones = () => ({ skin: TONES.skin[2].slice(), hair: TONES.hair[1].slice(), clothes: TONES.clothes[0].slice() });
  const validTones = (t) => !!t && ["skin", "hair", "clothes"].every((band) =>
    Array.isArray(t[band]) && t[band].length === 3 && t[band].every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
  // Shared with the cartridge (R-20261225-78).
  const STARTERS = ["paladin", "warden", "thief", "kickboxer", "director"];
  // More mantles open as your account levels up, in Story Mode only (R-20261221-12): two a level from level 3 (EB3). The order was worked out once from the
  // threat board: rated classes best first, then the unrated by name, then everyone rated Legend or Omega, weakest first, and the Monkey King.
  // It's kept as a list so a new rating never moves a class the player is waiting for.
  const OPENING_ORDER = [
    "jatayu", "fieldBotanist", "indrajit", "starfarer", "super_heroine", "wizard", "mma_fighter", "animalTamer", "clockwork", "white_jacket_gunner",
    "treasure_hunter", "knight", "anime_protagonist", "kumbhakarna", "aviator_hero", "ninja", "super_hero", "teleporter", "student", "barbarian",
    "bard", "musician", "rapper", "anime_duelist", "pioneer", "actor", "magistrate", "shaman", "cyph", "medusa", "frogan", "shardback", "soldier",
    "robot_mechanic", "jazz_musician", "jiang_qing", "hedge_witch", "engineer",
    "triumvirate_hero", "agent_swarm", "android_maker", "arantxa", "arborist", "architect", "police_officer", "agi", "astronaut", "auditor_goblin",
    "bastet", "big_game_hunter", "black_armor", "black_swan_warrior", "boarman", "bronze_admin", "burlesque_dancer", "celestial_priestess", "chef",
    "chitin_bishop", "chitinous_archbishop", "cleric", "cloaked_drifter", "clown", "cyanotype_artist", "hooded_cyber_rogue", "daedalus",
    "deepsea_warrior", "defective_machine", "detective", "devouring_mother", "doctor", "ecologist", "eldritch", "ember_judge", "esker", "fbi_agent",
    "ferryman", "florence_oloo", "forest_spirit", "gardener", "gemini", "general", "gladiatrix", "greek_hero", "hacker", "horned_suit",
    "hot_pot_berserker", "hypebeast", "jpop_idol", "jambavan", "jujutsu_sorcerer", "lakshmana", "leviathan_suit", "magenta_trickster", "maid",
    "mandodari", "mangaka", "mao_zedong", "marine_chemist", "mason", "memorialist", "mma_fighter_alternate", "modern_artist", "mutant_boar",
    "mycologist", "neon_dj", "neon_idol", "new_oni", "odysseus", "oil_billionaire", "oni_yokozuna", "origamist", "ornithopter", "pathfinder",
    "policeOfficer", "pearl_diver", "pharaoh", "planner", "president", "artemesia", "rainkeeper", "ranger", "ravana", "remora_adventurer",
    "ritual_chanter", "rogue", "sailor", "samurai", "scale_firmware", "scientist", "seedkeeper", "sieve", "steam_walker", "super_villain",
    "supermodel", "surveyor", "tactical_operative", "teal_eel", "tech_billionaire", "telekinetic_hero", "archivist", "arctic_guardian",
    "dark_elf_warrior", "hypnotist", "the_investor", "yogaInstructor",
  ];
  const OPEN_LAST = [
    "sita", "orgonite_trooper", "rama", "hanuman", "surpanakha", "martial_artist", "monkey_king",
  ];
  const FIRST_LEVEL = 3, PER_LEVEL = 2;
  // A class added since, and not in the list yet, opens just before the strongest.
  function opensAt(id) {
    if (STARTERS.includes(id)) return 1;
    const late = OPEN_LAST.indexOf(id), at = late >= 0 ? OPENING_ORDER.length + late : OPENING_ORDER.indexOf(id);
    return FIRST_LEVEL + Math.floor((at < 0 ? OPENING_ORDER.length : at) / PER_LEVEL);
  }
  // The story picker and the Skills pane use the same playable cast. A new class
  // gets opensAt's fallback level even before the ladder has a row for it.
  function roster() {
    return Object.entries(characters())
      .filter(([id, ch]) => id === "warden" || (!ch.randomEventOnly && ch.configs?.length))
      .sort(([a, x], [b, y]) => a === "warden" ? -1 : b === "warden" ? 1 : (x.name || a).localeCompare(y.name || b));
  }
  function needsVictory(id, account) {
    const count = account?.victories?.monkey_king?.count;
    return id === "monkey_king" && !(Number.isInteger(count) && count > 0);
  }
  function isOpen(id, level, account) {
    // R-20261227-63: this last mantle needs both accomplishments, even with Early Mantle.
    if (id === "monkey_king") return !needsVictory(id, account) && opensAt(id) <= (Number(level) || 1);
    return opensAt(id) <= (Number(level) || 1)
      || (account?.perks?.earlyMantle === 1 && account.perkChoices?.earlyMantle === id);
  }
  const openAt = (level, account) => roster().map(([id]) => id).filter((id) => isOpen(id, level, account));
  function earlyChoices(account) {
    return roster().filter(([id]) => id !== "monkey_king" && opensAt(id) > (account?.level || 1))
      .map(([id, ch]) => ({ id, name: ch.name || id, level: opensAt(id) }));
  }
  const rackSize = (account) => 1 + Math.min(2, Math.max(0, Math.floor(Number(account?.perks?.mantleRack) || 0)));
  const person = (id) => PEOPLE.find((p) => p.id === id) || null;
  function artFor(id, choice) {
    const p = person(id);
    return p && choice && choice === p.alternate ? p.alternate : p?.art || null;
  }
  // Your own look: the one place a story puts the person's drawings on whoever they play (EB2). The class still fights; only the picture changes.
  function dress(participant, state) {
    const art = state?.look === "own" ? artFor(state.person, state.personArt) : null;
    if (!art) return participant;
    // EB4 (R-20261228-19): the made look carries its tones onto the unit, so the
    // battle draws recoloured. Tones name only a picture (T3's false-alarm note).
    // Copied, not aliased: nothing mutates them today, and no alias should grow one.
    const made = state.person === "made" && validTones(state.madeTones)
      ? { madeTones: { skin: state.madeTones.skin.slice(), hair: state.madeTones.hair.slice(), clothes: state.madeTones.clothes.slice() } } : {};
    return { ...participant, sprite: art, ...made };
  }
  const NAME_LIMIT = 24;
  function cleanName(raw) {
    if (typeof raw !== "string") return "";
    const name = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
    return Array.from(name).length <= NAME_LIMIT && /[\p{L}\p{N}]/u.test(name)
      && /^[\p{L}\p{M}\p{N} .·&'’‐‑-]+$/u.test(name) ? name : "";
  }
  // Receive the same Tracery runtime used for dialogue. It loads after this module in the app.
  function rollName(tracery, grammar, previous = "", seed = Math.random()) {
    const deck = tracery.fromObjects({ events: { name: grammar.origin } }, grammar);
    for (let i = 0; i < 12; i++) {
      const pick = deck.say("name", { seed: `${seed}:${i}` });
      const name = !pick.fallback && cleanName(pick.text);
      if (name && name !== previous) return name;
    }
    return "";
  }
  const takesUp = (who, className, name) => `${cleanName(name) || who?.name || "A civilian"} takes up the ${String(className).replace(/^The |,.*$/g, "")} mantle`;
  return { PEOPLE, STARTERS, OPENING_ORDER, OPEN_LAST, opensAt, isOpen, openAt, roster, needsVictory, earlyChoices, rackSize, NAME_LIMIT, person, artFor, dress, cleanName, rollName, takesUp, TONES, defaultTones, validTones };
});
