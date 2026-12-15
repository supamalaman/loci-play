"use strict";
// In-combat summon questions (Mala, 2026-10-07): in the battle game, calling a summon asks one quick
// question about it. Right answer = strong summon (+1 turn, ×1.2 ultimate); wrong or skipped = it
// still comes, at base strength, and the explanation is shown. Questions test what the summon
// DOES and what it COSTS, which is exactly what the player needs to use it well.
//
//   pickQuestion(summonKey, seed)            → { id, prompt, choices, answer, explain }
//   scoreAnswer(summonKey, questionId, choice) → { correct, bond, durationBonus, potencyMul, explain }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSummonQuestions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const reward = { correct: { bond: 2, durationBonus: 1, potencyMul: 1.2 }, wrong: { bond: 1, durationBonus: 0, potencyMul: 1 } };

  const bank = {
    aziza: [
      { id: "aziza-steady", prompt: "At what Coherence does Aziza first match a standard Familiar’s base strength and stay?", choices: ["50 Coherence", "20 Coherence", "100 Coherence"], answer: 0, explain: "She is Faint below 50, then matches a standard Familiar until Full Coherence." },
      { id: "aziza-coherence", prompt: "When does Aziza stay until defeated or the battle ends?", choices: ["At 100 Coherence", "At 50 Coherence", "As soon as she is housed"], answer: 0, explain: "At 50 Coherence Aziza matches a standard Familiar's base strength and stay. At 100 she grows stronger and has no turn limit." },
    ],
    the_king: [
      { id: "king-law", prompt: "While There Is Only the Law holds, what can't the King do?", choices: ["Move", "Attack", "Be damaged"], answer: 0,
        explain: "The law binds its owner too: the King is rooted while his allies are protected." },
      { id: "king-exception", prompt: "Sovereign Exception lets one effect through a boundary. Who must obey that same exception?", choices: ["Only his enemies", "The King himself", "Nobody"], answer: 1,
        explain: "Authority gains strength through reciprocal obligation: the King is bound by his own exclusion." },
    ],
    mitsuko: [
      { id: "mitsuko-carry", prompt: "I Will Carry It turns damage Mitsuko takes for others into stored protection. Who can that protection NOT shield?", choices: ["The player", "Mitsuko herself", "Other allies"], answer: 1,
        explain: "Stored protection is for others; it can't protect Mitsuko herself." },
      { id: "mitsuko-share", prompt: "No One Falls Alone links allies so damage is shared. Does sharing reduce the total damage taken?", choices: ["Yes, it shrinks it", "No, it only spreads it", "Yes, it reflects it"], answer: 1,
        explain: "Redistribution conserves total damage; it spreads the load so no one falls alone." },
    ],
    inner_child: [
      { id: "child-rules", prompt: "Let's Play Something Else changes a rule. Who does the new rule apply to?", choices: ["Only the player's side", "Every combatant, enemies too", "Only enemies"], answer: 1,
        explain: "Imagination opens possibilities others can also exploit: announced changes apply to everyone." },
      { id: "child-otherwise", prompt: "It Could Be Otherwise reinterprets a committed move. What must stay the same?", choices: ["Cost, target and revealed facts", "Only the damage", "Nothing"], answer: 0,
        explain: "The revision keeps cost, target and already-revealed facts; only the interpretation changes." },
    ],
    perimeter_guardian: [
      { id: "guardian-pattern", prompt: "The Guardian defends against a pattern it has survived. Which change gets past that defence?", choices: ["Using the same attack harder", "Changing timing, route or harm channel", "Waiting a turn"], answer: 1,
        explain: "The defence only covers the recorded pattern's bounds: change how the attack arrives." },
      { id: "guardian-ult", prompt: "You Cannot Frighten Me the Same Way Twice protects against which harm channels?", choices: ["All of them", "Only channels already seen this battle", "Only impact"], answer: 1,
        explain: "Survived threats become specific protections: only channels that have already hit you." },
    ],
    napoleon: [
      { id: "napoleon-point", prompt: "Everything Arrives Here concentrates force on one place. What does that cost?", choices: ["Nothing", "Support everywhere else", "All of Napoleon's LF"], answer: 1,
        explain: "Convergence wins locally by accepting exposure elsewhere." },
      { id: "napoleon-target", prompt: "Where does Napoleon's burst land?", choices: ["On himself", "Around your current target", "On a random tile"], answer: 1,
        explain: "He commits to the decisive point: the enemy you are already attacking." },
    ],
    kobe: [
      { id: "kobe-refine", prompt: "Again, Until It Answers builds refinement from repeated attempts. What wipes it out?", choices: ["Changing objectives", "Missing once", "Taking damage"], answer: 0,
        explain: "Refinement is against the same obstacle; switching targets discards it." },
      { id: "kobe-commit", prompt: "During One More Possession, what can't Kobe do?", choices: ["Deal damage", "Retarget or retreat", "Move"], answer: 1,
        explain: "Committing the refinement means no retargeting, reserve swap or retreat until it ends." },
    ],
    aristotle: [
      { id: "aristotle-necessary", prompt: "Necessary, Not Merely Present targets which part of an effect?", choices: ["Its output", "A prerequisite it can't work without", "Whatever is closest"], answer: 1,
        explain: "Precision comes from distinguishing necessity from coincidence: break the load-bearing condition." },
      { id: "aristotle-counter", prompt: "How can an enemy protect an effect from Aristotle?", choices: ["Give it redundant prerequisites", "Stand closer", "Use a bigger number"], answer: 0,
        explain: "If two independent supports exist, removing one doesn't break it, like a cycle versus a bridge." },
    ],
    // Goethe hot-build (Muse Berry BD, 2026-10-29): what The Deed does, what the nova spares.
    goethe: [
      { id: "goethe-deed", prompt: "The Deed strikes one enemy and holds it. What does the target lose?", choices: ["Its footing: rooted where it stands", "All of its LF", "Its weapon"], answer: 0,
        explain: "The act has consequences: damage now, and rooted where it stands." },
      { id: "goethe-night", prompt: "Walpurgis Night bursts around your current target. Who is safe inside the burst?", choices: ["Your enemies", "Your allies: ordered novas never hit your side", "No one"], answer: 1,
        explain: "Ordered novas are announced and spare your side; only hostiles burn." },
    ],
    genghis_khan: [
      { id: "genghis-open", prompt: "The Unoccupied Route gets stronger with what?", choices: ["Forces bunched together", "Connected, open space", "Narrow corridors"], answer: 1,
        explain: "Distributed mobility needs open, connected routes; concentrating forces weakens it." },
      { id: "genghis-counter", prompt: "What's the best counter to Genghis Khan's routes?", choices: ["Close routes and compress the arena", "Spread out", "Ignore him"], answer: 0,
        explain: "Closing routes and forcing a narrow confrontation removes his advantage." },
    ],
    mosaic: [
      { id: "mosaic-tiles", prompt: "The Mosaic is made of what it strikes. What makes it hit harder?", choices: ["Wounding different foes, each lending a tile", "Striking the same foe again and again", "Standing far from its user"], answer: 0,
        explain: "Each different foe it wounds lends it a tile, up to three (four once it has climbed to clean); every tile adds to its later hits." },
      { id: "mosaic-strain", prompt: "What happens to the Mosaic's tiles when it is pulled past its leash and strains?", choices: ["Every tile falls away", "It keeps them", "It gains one more"], answer: 0,
        explain: "Strain breaks its pattern: every lent tile falls away, so keep it close." },
    ],
    homunculus: [
      { id: "homunculus-program", prompt: "The Alchemical Homunculus runs a declared program. When can its user rewrite it?", choices: ["At the start of the user's turn", "Anytime mid-turn", "Only after the Homunculus falls"], answer: 0,
        explain: "The program is public: its user can rewrite it only at the start of their own turn." },
      { id: "homunculus-echo", prompt: "Does damage to the Alchemical Homunculus reflect back to its user?", choices: ["No, far tandems do not reflect", "Yes, half of all damage", "Only when strained"], answer: 0,
        explain: "Automatic/far tandems with leash > 2 do not reflect damage to their user." },
    ],
    instar: [
      { id: "instar-leash", prompt: "What is the Instar's larval leash?", choices: ["3 tiles", "1 tile", "8 tiles"], answer: 0,
        explain: "The Instar starts in Form I with a 3-tile leash." },
      { id: "instar-molt", prompt: "How do tandems grow across forms?", choices: ["Through need-triggered molts", "By earning XP", "By leveling up in rooms"], answer: 0,
        explain: "Tandem forms molt when fiction events demand it, never at XP thresholds." },
    ],
    zherm: [
      { id: "zherm-nodes", prompt: "The Body Is a Colony spreads Zherm across fungal nodes. What's the weakness?", choices: ["Nodes can be isolated or destroyed", "He can't move", "He can't heal"], answer: 0,
        explain: "Distributed survival trades concentrated strength for dependence on the network." },
      { id: "zherm-ult", prompt: "Nothing Here Is Only Me bursts spores. What happens to allies inside the burst?", choices: ["They take damage", "They heal", "Nothing"], answer: 1,
        explain: "The colony wakes: it damages hostiles and heals allies caught in it." },
    ],
    gaia: [
      { id: "gaia-accord", prompt: "Gaia keeps her accord only while something holds. What is it?", choices: ["The land's condition", "Her health", "Your level"], answer: 0,
        explain: "Her support scales with the land's condition: wound the land and the accord weakens; tend it and she is strong." },
      { id: "gaia-max", prompt: "What raises Gaia into the World Goddess?", choices: ["Pouring an open Dream Space and a full ultimate bar into her revealed form", "Losing half her life", "A capture ritual"], answer: 0,
        explain: "Dream Space reveals the Wounded Ground; the MAX channel, the dream plus a full bar, makes her the World Goddess for the rest of her stay." },
    ],
    little_king: [
      { id: "lk-recognise", prompt: "You Already Recognized Me works through a disguise. How do you shut it down?", choices: ["Authenticate the source", "Attack harder", "Move away"], answer: 0,
        explain: "Borrowed authority depends on recognition: verify the source and the channel closes." },
      { id: "lk-ult", prompt: "All Rise for the Wrong King drains action points. How can an enemy resist it?", choices: ["By guarding (verifying the claim)", "By being far away", "They can't"], answer: 0,
        explain: "There is a verification window: guarding during it resists the command." },
    ],
    raven: [
      { id: "raven-thought", prompt: "Thought and Memory has a second half besides the damage cut. What does it give allies within 3?", choices: ["+1 movement for 2 turns", "A free Guard", "Healing each turn"], answer: 0,
        explain: "Thought looks ahead: allies within 3 also move +1 for 2 turns." },
      { id: "raven-memory", prompt: "Thought and Memory takes damage off your allies. From which harm?", choices: ["Every channel", "Channels already used in a hit this battle", "Only impact"], answer: 1,
        explain: "Memory keeps only what it has seen: a channel counts once any hit this battle has used it, so it does little before the first hits land." },
    ],
    // Familiar art wave: what each call does and what it costs (FW1 stubs; FW2 adds the glide, the steal and the slime, R-20261204-59).
    cat_owl: [
      { id: "catowl-arrive", prompt: "What does the Cat-Owl do the moment you call it?", choices: ["Reveals concealed foes within 3 and Exposes the nearest", "Heals you", "Slows every foe"], answer: 0,
        explain: "Eyes in the Dark: concealment within 3 ends, and the nearest foe takes ×1.25 damage from everyone but the Cat-Owl until its next turn." },
      { id: "catowl-dodge", prompt: "How does a foe avoid the Cat-Owl's call?", choices: ["Stay more than 3 tiles from where it lands", "Guard", "It cannot"], answer: 0,
        explain: "The reveal reaches 3 tiles from its landing tile and no further." },
      { id: "catowl-glide", prompt: "The Cat-Owl glides in. How long does it fly?", choices: ["Until the end of its first turn", "For the whole battle", "Only while it is Exposed"], answer: 0,
        explain: "The glide carries it over water and hazards on its first turn; then it lands and walks like any other familiar." },
    ],
    magical_slug: [
      { id: "slug-arrive", prompt: "What does the Magical Slug do the moment you call it?", choices: ["Covers its tile and the open tiles beside it in slime", "Stuns every foe", "Reveals hidden foes"], answer: 0,
        explain: "A glimmering pool: slime on its tile and the open tiles beside it for 3 rounds; each step onto it costs any walker but the Slug 2 AP more (flyers and Gaia step free)." },
      { id: "slug-trail", prompt: "Who pays extra to step on the Slug's slime?", choices: ["Every walker but the Slug, allies too", "Only foes", "Nobody once it leaves"], answer: 0,
        explain: "Slime does not know sides: your own allies pay the 2 AP too. Flyers and Gaia step free, and the Slug walks its own slime for nothing." },
      { id: "slug-ult", prompt: "What does Soothing Slime do?", choices: ["Heals allies within 2 for 10 LF", "Deals damage", "Grants a Guard"], answer: 0,
        explain: "It is a heal for allies within 2: 10 LF, or 12 after a right answer like this one." },
    ],
    monkey_companion: [
      { id: "monkey-arrive", prompt: "What does the Monkey do the moment you call it?", choices: ["Snatches the nearest item within 2 for you, or else Staggers the nearest foe", "Heals you", "Calls a second monkey"], answer: 0,
        explain: "Monkey Business: a loose item within 2 goes into your pack if you have a free slot; with nothing to grab, the nearest foe within 2 is Staggered (Shock Eater forgets it)." },
      { id: "monkey-full", prompt: "Your pack is full and an item lies beside the Monkey. What happens when you call it?", choices: ["It Staggers the nearest foe instead", "It drops one of yours", "It eats the item"], answer: 0,
        explain: "No free slot, no grab: the call falls back to the Stagger." },
      { id: "monkey-ult", prompt: "What does Barrel of Monkeys give?", choices: ["Allies within 2 move +1 for 2 turns", "A 20-potency burst", "A free call"], answer: 0,
        explain: "It is a buff: +1 move to allies within 2 for 2 turns." },
    ],
    // Roman Emperor S1 (muse-roman-emperor-spec S1): what the call costs, what the reveal changes.
    roman_emperor: [
      { id: "emperor-cost", prompt: "Calling the Emperor spends most of a turn. What does the call itself cost?", choices: ["80 action points and 8 phi", "Nothing but the pact", "Half his remaining life"], answer: 0,
        explain: "Summoning is a big spend: most of a turn plus phi, so bank a turn with Stall first." },
      { id: "emperor-reveal", prompt: "Dream Space reveals Marcus Aurelius. What changes?", choices: ["He returns to the palace", "Name, sprite, greater life and potency", "Nothing until the next battle"], answer: 1,
        explain: "The reveal swaps his name and sprite, raises his life and potency. His Meditations has no battle effect yet." },
    ],
  };

  function hash(str) {
    let h = 2166136261;
    for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function pickQuestion(key, seed = 0, { hintCount = 0 } = {}) {
    const list = bank[key] || [];
    if (!list.length) return null;
    const q = list[Math.floor(hash(`${seed}:${key}`) * list.length)];
    let choiceMap = q.choices.map((_, i) => i);
    // A Mnemonic Charm removes one wrong option while preserving a reversible answer map.
    for (let i = 0; i < Math.min(Math.max(0, hintCount), q.choices.length - 2); i++) {
      const wrong = choiceMap.findIndex((n) => n !== q.answer);
      if (wrong >= 0) choiceMap.splice(wrong, 1);
    }
    return { id: q.id, prompt: q.prompt, choices: choiceMap.map((i) => q.choices[i]), answer: choiceMap.indexOf(q.answer),
      choiceMap, hinted: choiceMap.length < q.choices.length, explain: q.explain };
  }

  // choice: index, or null when skipped.
  function scoreAnswer(key, questionId, choice, { choiceMap = null } = {}) {
    const q = (bank[key] || []).find((x) => x.id === questionId);
    if (!q) return { correct: false, ...reward.wrong, explain: "No question." };
    const sourceChoice = choice == null ? null : (choiceMap ? choiceMap[choice] : choice);
    const correct = sourceChoice === q.answer;
    return { correct, ...(correct ? reward.correct : reward.wrong), explain: q.explain, answer: q.answer, skipped: choice == null };
  }

  return { bank, reward, pickQuestion, scoreAnswer };
});
