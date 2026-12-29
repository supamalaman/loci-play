"use strict";
// Summons: allies the player calls out of the memory palace for a few turns (Mala, 2026-10-07).
// They are AI-controlled; each has an ATTITUDE (how it chooses targets and positions) and its own voice
// (dialogue/summon-voices.js). Roster and signatures are Mala's (pasted design, 2026-10-07).
//
// Shipping rule: every summon fights NOW with a stand-in kit built from concepts the engine already has.
// Its own concepts and signature/ultimate are recorded as `spec` until each new concept passes the
// character brief's newConcept checklist (mechanism, limits, abilities, lenses, authored edges).
// Plain data only. All numbers PROVISIONAL.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSummonData = factory();
})(typeof self !== "undefined" ? self : this, function () {

  const rules = {
    // Summon effort (Mala, 2026-10-10): manifesting a tulpa is a BIG spend. 80 of a turn's 100 action points leaves
    // enough for a Guard (15) or two steps (10 each) and nothing else: no technique (25+), no committed strike.
    // The way to summon AND act is to prepare for it: Stall banks up to one turn, so a banked turn (up to 200 AP)
    // pays for the summon and still leaves a full action. Inside Dream Space it costs half (dream/dreamspace.js).
    actionCost: 80,
    phiCost: 8,
    baseDuration: 3,              // the summon's own turns before it returns to the palace
    bondBonusDuration: 1,         // +1 turn when the summon's palace room is fully recalled
    maxActive: 1,
    oncePerEncounter: true,       // a summon that leaves (expired or defeated) can't be called again this battle
    appearsWithin: 2,             // tiles from the player
    maxLF: 45,
    // Death's door (Mala, 2026-10-10): when the summoner is downed with action points still unspent, there is a small
    // chance one of their unlocked, unused summons arrives unbidden to defend the body. The battle is not lost while
    // that summon stands; it stays its normal number of turns and the loss resolves when it leaves or falls.
    // Chance = base + perTurnOfAp × (AP left ÷ 100), capped: 10% with a sliver of AP, 20% with a full turn unspent.
    // It is a gamble on purpose (Mala): the fallen must still hold the summon's own cost in unspent action points
    // (requiresSummonCost: rules.actionCost, 80), so the way to court it is to Stall while badly hurt instead of
    // guarding. A Gambler (insight trait) qualifies with half of that (40) and is twice as likely.
    deathDoor: { baseChance: 0.10, perTurnOfAp: 0.10, maxChance: 0.20, oncePerBattle: true, spendsRemainingAp: true, requiresSummonCost: true,
      gambler: { trait: "gambler", chanceMul: 2, costMul: 0.5, bankBelowLf: 0.35 } },
    palaceWalk: "mind-palace",    // the walk whose rooms hold the summons: the Mind Palace, walked in combat (ui.js showPalace, MP1)
    // Ordering a summon's ultimate (Mala, 2026-10-07): when the player's ultimate charge is FULL, the
    // player may spend all of it (a 20 AP command) to order the summon to fire its ultimate at the start
    // of its next turn. Novas are announced at order time (area fixed, the summon holds position,
    // enemies get the response window, ×1.40 announce bonus). If the summon leaves first, the order and
    // the charge are lost. Once per summon appearance.
    order: { chargeCost: "full", actionCost: 20, holdPosition: true, lostIfSummonLeaves: true, oncePerAppearance: true, announceMultiplier: 1.4 },
    // MAX channel (Mala, 2026-10-24): while your Dream Space is open, spend your FULL ultimate bar plus
    // 40 AP to pour the dream into a revealed Napoleon. The dream is consumed (it closes); he goes MAX
    // permanently for this stay: double turns, the Apotheosis Battery, a new ultimate. The cost is the
    // gate — AP, Dream and ULT all at once — so nothing about the form fades when the dream does.
    maxChannel: { chargeCost: "full", actionCost: 40 },
  };

  // Playable ultimates by type. `play` is what ships now with existing effects; the summon's
  // `ultimate.mechanism` remains the full design target.
  //   heal: restore LF to allies in radius      buff: timed status on allies in radius (or everyone)
  //   nova: burst on hostiles in radius around a centre (damage, stun or dispel; allies are unharmed)
  const ultimateTypes = { buff: "Strengthens allies for a few turns.", heal: "Restores allies' LF.", nova: "Bursts on every hostile in an area; announced, so they can respond." };

  // How each attitude steers the shared AI scorer. Weights multiply the engine's candidate score.
  //   target: who it prefers to hit; position: where it likes to stand; guard: willingness to block for the player.
  const attitudes = {
    sovereign:  { label: "Sovereign",  target: "strongestThreat", position: "holdGround",   weights: { damage: 1.0, control: 1.4, protect: 0.8, risk: 0.6 }, text: "Holds a line, enforces one rule, and refuses to retreat past it." },
    protective: { label: "Protective", target: "attackerOfWeakestAlly", position: "nearWeakestAlly", weights: { damage: 0.6, control: 0.8, protect: 1.8, risk: 1.2 }, text: "Stays beside whoever is hurt most and takes hits for them." },
    playful:    { label: "Playful",    target: "seededRandom",  position: "wander",       weights: { damage: 0.9, control: 1.2, protect: 0.6, risk: 1.0 }, text: "Unpredictable on purpose: picks surprising targets and odd angles." },
    vigilant:   { label: "Vigilant",   target: "lastAttacker",  position: "guardPlayer",  weights: { damage: 0.8, control: 1.0, protect: 1.4, risk: 0.5 }, text: "Watches what hit the player and answers that exact threat." },
    commanding: { label: "Commanding", target: "focusFire",     position: "behindFront",  weights: { damage: 1.3, control: 1.0, protect: 0.7, risk: 0.5 }, text: "Joins whatever the player is already attacking: concentrate force." },
    relentless: { label: "Relentless", target: "sameTargetUntilDown", position: "close", weights: { damage: 1.5, control: 0.6, protect: 0.4, risk: 1.4 }, text: "Picks one opponent and keeps going until it answers." },
    analytical: { label: "Analytical", target: "loadBearing",   position: "keepDistance", weights: { damage: 0.9, control: 1.5, protect: 0.8, risk: 0.4 }, text: "Breaks the effect everything else depends on (walls, parries, delayed strikes)." },
    roaming:    { label: "Roaming",    target: "isolated",      position: "flank",        weights: { damage: 1.2, control: 0.8, protect: 0.5, risk: 1.0 }, text: "Takes the open route around and hits whoever is alone." },
    spreading:  { label: "Spreading",  target: "clustered",     position: "close",        weights: { damage: 1.1, control: 1.0, protect: 1.0, risk: 1.2 }, text: "Goes where enemies bunch up; durable and hard to remove." },
    deceptive:  { label: "Deceptive",  target: "unaware",       position: "keepDistance", weights: { damage: 0.8, control: 1.4, protect: 0.5, risk: 0.6 }, text: "Works through tells and misdirection; avoids a straight fight." },
  };

  // standIn: concepts from content.js the summon uses until its own concepts exist.
  // proposed: Mala's concept design (primary/secondary/reserve/personal), kept verbatim.
  function azizaStage(coherence) {
    if (coherence >= 100) return { name: "Full Coherence", maxLF: 70, duration: null, potency: 1.35 };
    if (coherence >= 50) return { name: "Steady", maxLF: rules.maxLF, duration: rules.baseDuration, potency: 1 };
    return { name: "Faint", maxLF: 30, duration: 2, potency: 0.8 };
  }

  function azizaStageLine(coherence) {
    const stage = azizaStage(coherence);
    return `Coherence ${coherence}/100 · ${stage.name} · ${stage.maxLF} base LF · ${stage.duration == null ? "no turn limit" : `${stage.duration} base turns`}`;
  }

  const summons = {
    aziza: {
      name: "Aziza", room: "aziza-tenant", sprite: "aziza-tenant", tenantOnly: true,
      attitude: "protective", standIn: { primary: "pathway", secondary: "boundary" },
      identity: "The One Who Knows the Ways. Housing Aziza makes her callable. At 50 Coherence she matches a familiar; at 100 she stays until defeated or the battle ends.",
      signature: {
        name: "Manifest Aziza", status: "ready", mechanism: "Call your housed tenant. Coherence sets her Life Force, strength and stay.",
        constraint: "Uses the normal familiar slot and call cost. Once per battle.",
        counters: ["Defeat her battle body", "Leave a timed manifestation to expire"],
      },
      ultimate: {
        name: "Find the Way Home",
        mechanism: "Recover Life Force for nearby allies on her next turn.",
        play: { type: "heal", radius: 2, heal: 12, text: "Heals allies within 2 tiles. The base heal is 12 LF, scaled by her Coherence and the summon answer." },
      },
    },
    the_king: { name: "The King", trueForm: { sprite: "the-king-true-form", name: "The King · True Form", provisional: true,
      maxLFMul: 1.4, potencyMul: 1.1, pfRegenAdd: 0, revealEffect: { kind: "royalTribute" },
      // Royal Tribute is read by account/loot.js (rollDrops): one guaranteed extra roll, rarer odds on every roll.
      tribute: { extraRolls: 1, rarityMul: { common: 0.5, uncommon: 1.5, rare: 2.5, legendary: 2 }, rarityFloor: { rare: 0.6, legendary: 0.1 } },
      traits: [
        { id: "royalTribute", name: "Royal Tribute", text: "Once his true form has been revealed, this battle pays tribute: one guaranteed extra loot roll, and every roll is likelier to be uncommon, rare or legendary. It holds even if he returns to the palace or the battle is lost." },
        { id: "crownedBearing", name: "Crowned Bearing", text: "+40% maximum LF and +10% technique potency." } ],
      technique: { id: "kneel", name: "Kneel", kind: "decree", cooldown: 2, range: 4, rootTurns: 1, stunPoints: 15,
        text: "The strongest enemy within 4 is ordered to kneel: it cannot move on its next turn and loses 15 action points. Every other turn." },
      text: "Dream Space reveals the King crowned: +40% maximum LF, +10% technique potency, Royal Tribute on this battle's loot, and the Kneel decree." },
      source: "Mind palace", attitude: "sovereign", room: "throne-hall",
      pact: { call: { pf: 6, seeds: 60 }, duration: 4 },   // summon pact terms (Mala-tunable): per-call price + rounds answered
      standIn: { primary: "boundary", secondary: "barrier" },
      proposed: { primary: "Boundary", secondary: "Hierarchy", reserve: "Commitment", personal: "Sovereignty" },
      signature: { name: "Sovereign Exception", status: "spec", mechanism: "Declare one permitted exception to a boundary; strengthen resistance against excluded effects.", constraint: "The King must obey the same exclusion.", counters: ["Exploit the exception", "Force him to cross his own boundary"] },
      ultimate: { name: "There Is Only the Law", status: "spec", mechanism: "Establish a domain with one governing restriction and one public exception.", constraint: "Restriction also binds its owner; cannot be rewritten during activation." ,
        play: { type: "buff", radius: 2, status: { id: "lawsProtection", damageTakenMul: 0.7, duration: 2 }, selfStatus: { id: "boundByLaw", rooted: true, duration: 2 },
        text: "Allies within 2 take 30% less damage for 2 turns. The law binds the King too: he can't move while it holds." } },
      identity: "Authority gains strength through reciprocal obligation." },

    mitsuko: { name: "Mitsuko", trueForm: { name:"Mitsuko · True Form", sprite:"mitsuko-true-form", provisional:true,
      maxLFMul:1.5, potencyMul:1.25, pfRegenAdd:2, revealEffect:{kind:"dazzle",chance:0.4,fraction:0.25},
      text:"Dream Space reveals Mitsuko's armored true form: +50% maximum LF, +25% technique potency and +2 ΦF regeneration per turn. She retains it until she disappears." },
      // MAX (Mala, 2026-11-09, R-20261109-14 hot build; MX1): strength allocated by another's vulnerability. Her wards go to
      // whoever needs them most and never to her; her MAX link sends the most-hurt ally's share to her.
      maxForm: { sprite: "mitsuko-max", name: "Mitsuko · Sun Blossom MAX",
        maxLFMul: 1.2, potencyMul: 1.25, turnsMul: 2, revealEffect: { kind: "petalWard", protection: 10, turns: 2 },
        traits: [
          { id: "fullBloom", name: "Full Bloom", text: "The dream becomes the garden: twice the turns on the field, and the form outlives the dream, returning to the palace when its turns end." },
          { id: "petalWard", name: "Petal Ward", text: "+20% maximum LF and +25% technique potency. On rising she lays a 10-point petal ward on every ally in her region but herself, for 2 of their turns (it replaces only a weaker petal or flow-state ward). What she stores never protects her." } ],
        technique: { id: "wardFollowsNeed", name: "The Ward Follows Need", kind: "petalWard", cooldown: 2, range: 4, protection: 8, turns: 2,
          text: "The ally within 4 with the lowest share of its LF gets a petal ward of 8 base protection for 2 of its turns. Never Mitsuko herself, and it replaces only a weaker petal or flow-state ward, never armour, a hide or a cast ward. Every other turn." },
        ultimate: { name: "No One Falls Alone, Unbroken", status: "spec", mechanism: "A consenting damage-sharing network that she carries for its weakest member.",
          constraint: "Stored protection cannot protect Mitsuko herself; she takes the weakest share in full.",
          play: { type: "heal", radius: 4, heal: 20, status: { id: "sharedBurden", shareDamage: true, carry: true, duration: 3 },
          text: "Heals allies within 4 for 20 base LF and links them for 3 turns (the link ends as each one starts its third turn from now): damage to any linked ally is split evenly across the links, and while Mitsuko is on the field she takes the most-hurt linked ally's share herself." } },
        text: "The dream pours into Mitsuko and she rises in full bloom: twice the turns, petal wards for everyone but herself, and a link she carries for the weakest." },
      source: "Mind palace", attitude: "protective", room: "garden-of-care", pact: { call: { pf: 4, seeds: 35 }, duration: 3 },
      standIn: { primary: "adaptation", secondary: "barrier" },
      proposed: { primary: "Symbiosis", secondary: "Resilience", reserve: "Reciprocity", personal: "Care" },
      signature: { name: "I Will Carry It", status: "spec", mechanism: "Redirect part of an ally's incoming LF damage to herself; convert a bounded portion into protective capacity.", constraint: "Stored protection cannot protect Mitsuko herself.", counters: ["Sever the transfer route", "Separate allies", "Exhaust capacity"] },
      ultimate: { name: "No One Falls Alone", status: "spec", mechanism: "Create a consenting damage-sharing network.", constraint: "Redistribution conserves total damage before explicit protection effects." ,
        play: { type: "heal", radius: 3, heal: 18, status: { id: "sharedBurden", shareDamage: true, duration: 2 },
        text: "Heals allies within 3 for 18 LF and links them for 2 turns: damage to any linked ally is split evenly across the links." } },
      identity: "Strength allocated according to another's vulnerability." },

    inner_child: { chanceTraits: [["imaginative", 0.8]],   // Mala, 2026-10-12: children are usually Imaginative, this one included (engine.js liveSummon rolls it)
      name: "The Inner Child", trueForm: { sprite: "inner-child-true-form", name: "The Inner Child · True Form", provisional: true,
      maxLFMul: 1.2, potencyMul: 1, pfRegenAdd: 1, imaginaryFriend: true,
      traits: [
        { id: "imaginaryFriend", name: "Imaginary Friend", text: "While the Child is on the field in true form, every dream monster that was hostile to the player takes the Child's side: none of them attack him or his allies, and they only go after the player's enemies. They turn back the moment he leaves." },
        { id: "makeBelieve", name: "Make-Believe", text: "+20% maximum LF and +1 ΦF regeneration per turn." } ],
      technique: { id: "tagYoureIt", name: "Tag, You're It", kind: "imaginaryStrike", cooldown: 2, range: 5, potency: 8, perFriend: 6, maxFriends: 2, channel: "albedo",
        text: "Tags one enemy within 5 for 8 base LF damage, +6 for each dream monster playing on the Child's side (up to two). Every other turn." },
      text: "Dream Space reveals the Child with his imaginary friends: dream monsters hostile to the player side with him while he stays, and he can tag an enemy for them." },
      source: "Mind palace", attitude: "playful", room: "playroom", pact: { call: { pf: 4, seeds: 30 }, duration: 3 },
      standIn: { primary: "deception", secondary: "diffusion" },
      proposed: { primary: "Analogy", secondary: "Translation", reserve: "Uncertainty", personal: null },
      signature: { name: "It Could Be Otherwise", status: "spec", mechanism: "Once per encounter, replace a committed secondary application with another compatible interpretation before resolution.", constraint: "Preserve cost, target, and already-revealed facts.", counters: ["Restrict valid alternatives", "Bait the revision"] },
      ultimate: { name: "Let's Play Something Else", status: "spec", mechanism: "Temporarily change one arena rule selected from a validated menu.", constraint: "Announced change applies equally to every combatant." ,
        play: { type: "buff", radius: "all", affects: "everyone", status: { id: "newRules", moveAdd: 1, duration: 2 },
        text: "New rules, for everybody: every combatant on the board, enemies included, gets +1 move for 2 turns." } },
      identity: "Imagination opens possibilities others can also exploit." },

    perimeter_guardian: { name: "The Perimeter Guardian", trueForm: { sprite: "perimeter-guardian-true-form", name: "The Perimeter Guardian · True Form", provisional: true,
      maxLFMul: 1.3, potencyMul: 1.1, pfRegenAdd: 0, revealEffect: { kind: "psychology" },
      // What Hunted Me: each damage type that gets through is taken at perHit of its last rate from then on, never below floor.
      adapt: { perHit: 0.8, floor: 0.4 },
      traits: [
        { id: "whatHuntedMe", name: "What Hunted Me Now Guards Me", text: "It learns what hurt it: each damage type that wounds it does 20% less to it from then on, down to 40% of full." },
        { id: "hundredEyes", name: "A Hundred Eyes", text: "The old nightmare, awake and on your side: +30% maximum LF and +10% technique potency." } ],
      technique: { id: "oldNightmare", name: "The Old Nightmare", kind: "dread", cooldown: 2, range: 4, stunPoints: 10, egoLoss: 0.2,
        text: "Turns every eye on the least steady enemy within 4: it loses 10 action points and some nerve, and if it was already cowed it may break and run. Every other turn." },
      text: "Dream Space reveals what the Guardian used to be: a nightmare of eyes that learns each way it is hurt, and can still frighten." }, source: "Former nightmare monsters defending the mind-palace perimeter", attitude: "vigilant", room: "perimeter-wall", pact: { call: { pf: 5, seeds: 40 }, duration: 3 },
      standIn: { primary: "adaptation", secondary: "inertia" },
      proposed: { primary: "Adaptation", secondary: "Memory", reserve: "Boundary", personal: "Integration" },
      signature: { name: "What Hunted Me Now Guards Me", status: "spec", mechanism: "After surviving a technique, record its delivery pattern and build a defense against repetition.", constraint: "Defense applies only within the recorded pattern's parameter bounds.", counters: ["Change timing", "Change route", "Change lens", "Change composition"],
        detail: "~/Documents/concept-combat-characters/afterwake.{proposal.json,review.md} (same signature; merged here as an ally)" },
      ultimate: { name: "You Cannot Frighten Me the Same Way Twice", status: "spec", mechanism: "Deploy several recorded defenses simultaneously.", constraint: "Announce the recognized patterns before resolution." ,
        play: { type: "buff", radius: 2, status: { id: "rememberedThreats", resistSeenChannels: 0.5, duration: 2 },
        text: "Allies within 2 take half damage from every harm channel already used in a hit this battle, for 2 turns." } },
      identity: "Survived threats become specific protective capabilities." },

    napoleon: { name: "Napoleon", trueForm: { sprite: "napoleon-true-form", name: "Napoleon · True Form", provisional: true,
      maxLFMul: 1.2, potencyMul: 1.2, pfRegenAdd: 0, revealEffect: { kind: "forcedMarch", moveAdd: 1, duration: 2 },
      traits: [
        { id: "forcedMarch", name: "Forced March", text: "On reveal, every living ally gets +1 move for 2 turns: the army arrives before it is expected." },
        { id: "artilleryOfficer", name: "Artillery Officer", text: "He was a gunner first. +20% maximum LF and +20% technique potency, and the Grand Battery is his to call." } ],
      technique: { id: "grandBattery", name: "Grand Battery", kind: "battery", cooldown: 2, range: 5, radius: 1, potency: 10, channel: "citrinitas",
        text: "Massed guns on the densest enemy cluster within 5: 10 base LF damage to every hostile within 1 of the aim point. Allies are never hit. Every other turn." },
      text: "Dream Space reveals Napoleon in the field: +20% maximum LF, +20% technique potency, a Forced March for his allies, and the Grand Battery." },
      // MAX (Mala, 2026-10-24): pour the open dream plus a full ult bar into a revealed Napoleon and he
      // goes MAX permanently for this stay. Double turns, the Apotheosis Battery every other turn, an
      // opening bombardment, and a new orderable ultimate. The dream is consumed by the channel.
      maxForm: { sprite: "cyber-napoleon", name: "Cyber Napoleon MAX",
        maxLFMul: 1.2, potencyMul: 1.25, turnsMul: 2, revealEffect: { kind: "bombardment", potency: 16 },
        traits: [
          { id: "totalMobilization", name: "Total Mobilization", text: "The dream becomes the army: twice the turns on the field, and the form outlives the dream, returning to the palace when its turns end." },
          { id: "emperorOrdnance", name: "The Emperor's Ordnance", text: "+20% maximum LF and +25% technique potency. The Grand Battery answers as the Apotheosis Battery." } ],
        technique: { id: "apotheosisBattery", name: "Apotheosis Battery", kind: "battery", cooldown: 2, range: 6, radius: 2, potency: 16, channel: "citrinitas",
          text: "The guns of the dream itself: 16 base LF damage to every hostile within 2 of the densest enemy cluster within 6. Allies are never hit. Every other turn." },
        ultimate: { name: "Everything Arrives Here, At Once", status: "spec", mechanism: "Commit the whole dream-battery to one location and resolution time.", constraint: "Other locations lose their support.",
          play: { type: "nova", centre: "playerTarget", radius: 2, potency: 26, channel: "citrinitas",
          text: "Everything converges on the player's current target: a 26-potency burst in radius 2 around it. Napoleon makes no other action that turn." } },
        text: "The dream pours into Napoleon and stays poured: Cyber Napoleon MAX — twice the turns, the Apotheosis Battery, and a form that outlives the dream." },
      source: "The Council; fictional game adaptation", attitude: "commanding", room: "council-napoleon", realPerson: true, pact: { call: { pf: 6, seeds: 50 }, duration: 3 },
      standIn: { primary: "pathway", secondary: "threshold" },
      proposed: { primary: "Synchronization", secondary: "Delegation", reserve: "Concentration", personal: null },
      signature: { name: "The Decisive Point", status: "spec", mechanism: "Concentrate delegated units' action capacity into one coordinated operation.", constraint: "Participating units surrender their next independent action.", counters: ["Interrupt coordination", "Deny the route", "Exploit recovery"] },
      ultimate: { name: "Everything Arrives Here", status: "spec", mechanism: "Commit available delegated units to one location and resolution time.", constraint: "Other locations lose their support." ,
        play: { type: "nova", centre: "playerTarget", radius: 1, potency: 18, channel: "citrinitas",
        text: "Everything converges on the player's current target: an 18-potency burst in radius 1 around it. Napoleon makes no other action that turn." } },
      identity: "Convergence wins locally by accepting exposure elsewhere." },

    kobe: { name: "Kobe", trueForm: { sprite: "kobe-true-form", name: "Kobe · True Form", provisional: true,
      maxLFMul: 1.2, potencyMul: 1.2, pfRegenAdd: 0, revealEffect: { kind: "fullCourtPress" },
      traits: [
        { id: "fullCourtPress", name: "Full Court Press", text: "On reveal, every living ally gets one free relocation to any open tile." },
        { id: "sameShotAgain", name: "Ten Thousand Makes", text: "The work shows: +20% maximum LF and +20% technique potency, and Fadeaway hits harder each time it lands on the same target." } ],
      technique: { id: "fadeaway", name: "Fadeaway", kind: "streak", cooldown: 1, range: 4, potency: 7, perStreak: 3, maxStreak: 3, channel: "albedo",
        text: "Shoots over one enemy within 4, every turn: 7 base piercing damage, +3 for each turn in a row it has taken the same target, up to +9. Changing target starts the count again." },
      text: "Dream Space reveals Kobe in rhythm: a Full Court Press for the whole side, then the same shot on the same opponent until it falls." }, source: "The Council; fictional game adaptation", attitude: "relentless", room: "council-kobe", realPerson: true, pact: { call: { pf: 5, seeds: 45 }, duration: 3 },
      standIn: { primary: "resonance", secondary: "adaptation" },
      proposed: { primary: "Accumulation", secondary: "Feedback", reserve: "Commitment", personal: null },
      signature: { name: "Again, Until It Answers", status: "spec", mechanism: "Failed but valid attempts earn bounded refinement against the same obstacle.", constraint: "Changing objectives discards refinement; duplicate attempts cannot farm stacks.", counters: ["Change the obstacle", "Force a target switch", "Punish predictability"] },
      ultimate: { name: "One More Possession", status: "spec", mechanism: "Commit accumulated refinement to one announced objective.", constraint: "No retargeting, reserve swap, or retreat until the sequence ends." ,
        play: { type: "buff", radius: 0, status: { id: "onePossession", damageMul: 1.5, lockTarget: true, durationAdd: 1, duration: 2 },
        text: "Locks onto one target: +50% damage against it and +1 turn on the field, but no retargeting or retreat until it ends." } },
      identity: "Persistent refinement sharpens power while narrowing choices." },

    aristotle: { name: "Aristotle", trueForm: { sprite: "aristotle-true-form", name: "Aristotle · True Form", provisional: true,
      maxLFMul: 1.15, potencyMul: 1.15, pfRegenAdd: 2,
      passives: { channelDamageMul: { nigredo: 0.85, albedo: 0.85, citrinitas: 0.85, rubedo: 0.85 } },
      traits: [
        { id: "goldenMean", name: "The Golden Mean", text: "Nothing in excess: he takes 15% less damage of every type." },
        { id: "theLyceum", name: "The Lyceum", text: "He teaches while he walks: +15% maximum LF, +15% technique potency and +2 ΦF regeneration per turn." } ],
      technique: { id: "firstPrinciples", name: "First Principles", kind: "syllogism", cooldown: 2, range: 5, stunPoints: 15,
        text: "Names what must be true about one enemy within 5: reveals one of its hidden cards (a trait first) to the player and refutes it, costing it 15 action points. Every other turn." },
      text: "Dream Space reveals Aristotle teaching: the Golden Mean blunts every kind of harm, and First Principles exposes and refutes one enemy at a time." },
      source: "The Council; fictional game adaptation", attitude: "analytical", room: "council-aristotle", realPerson: true, pact: { call: { pf: 4, seeds: 30 }, duration: 3 },
      standIn: { primary: "selectivity", secondary: "sightline" },
      proposed: { primary: "Abstraction", secondary: "Selectivity", reserve: "Analogy", personal: null },
      signature: { name: "Necessary, Not Merely Present", status: "spec", mechanism: "Identify and target an effect's necessary prerequisite instead of its output.", constraint: "Requires an observation action and correct dependency identification.", counters: ["Provide redundant prerequisites", "Conceal dependencies", "Complete independent effects"],
        detail: "Pairs with the math draft's R3 lemma chains: break the load-bearing lemma." },
      ultimate: { name: "Show Me What Must Be True", status: "spec", mechanism: "Publish a dependency model and attempt to break a necessary dependency.", constraint: "An incorrect model wastes the ultimate commitment." ,
        play: { type: "nova", centre: "self", radius: 3, effect: "dispel",
        text: "Shows what must be true: strips every enemy barrier, ward, parry and delayed strike within 3. No damage." } },
      identity: "Precision comes from distinguishing necessity from coincidence." },

    // Goethe hot-build (Muse Berry BD, 2026-10-29): the three Goethe sheets as one Palace
    // Summon — Young Goethe called from the palace, True Form revealed by Dream Space,
    // Ascended Scholar via the MAX channel. Art: goethe-poses shelf (2026-10-27).
    goethe: { name: "Goethe", trueForm: { sprite: "goethe-true-form", name: "Goethe · True Form", provisional: true,
      maxLFMul: 1.2, potencyMul: 1.2, pfRegenAdd: 0,
      traits: [
        { id: "stirbUndWerde", name: "Die and Become", text: "Every failure is material: +20% maximum LF and +20% technique potency." },
        { id: "exactFantasy", name: "Exact Fantasy", text: "He sees what is actually there: The Deed strikes the nearest enemy within 4 and roots it where it stands." } ],
      technique: { id: "theDeed", name: "The Deed", kind: "deed", cooldown: 2, range: 4, potency: 9, rootTurns: 1, channel: "rubedo",
        rootLabel: "Held by the Consequence", rootText: "is held by the consequence: no movement on its next turn.",
        text: "In the beginning was the deed: 9 base LF damage to the nearest enemy within 4, and it is rooted for 1 turn. Every other turn." },
      text: "Dream Space reveals Goethe in the study at midnight: +20% maximum LF, +20% technique potency, and The Deed — one committed act, with consequences." },
      maxForm: { sprite: "goethe-ascended", name: "Goethe · Ascended Scholar MAX",
        maxLFMul: 1.2, potencyMul: 1.25, turnsMul: 2,
        traits: [
          { id: "moreLight", name: "More Light", text: "The dream becomes the work: twice the turns on the field, and the form outlives the dream, returning to the palace when its turns end." },
          { id: "theDeedEternal", name: "The Deed, Eternal", text: "+20% maximum LF and +25% technique potency. The Deed answers as Ever Striving." } ],
        technique: { id: "everStriving", name: "Ever Striving", kind: "deed", cooldown: 2, range: 5, potency: 14, rootTurns: 1, channel: "rubedo",
          rootLabel: "Held by the Consequence", rootText: "is held by the consequence: no movement on its next turn.",
          text: "Whoever strives with all his might: 14 base LF damage to the nearest enemy within 5, rooted for 1 turn. Every other turn." },
        ultimate: { name: "The Deed, Eternal", status: "spec", mechanism: "Burn one night of the dream into a single eternal act.",
          constraint: "Goethe makes no other action that turn.",
          play: { type: "nova", centre: "playerTarget", radius: 2, potency: 24, channel: "rubedo",
          text: "The night's work converges on the player's current target: a 24-potency burst in radius 2 around it. Goethe makes no other action that turn." } },
        text: "The dream pours into Goethe and he rises as the Ascended Scholar: twice the turns, Ever Striving, and a form that outlives the dream." },
      source: "The Council; fictional game adaptation", attitude: "analytical", room: "council-goethe", pact: { call: { pf: 4, seeds: 35 }, duration: 3 }, realPerson: true,
      standIn: { primary: "imagination", secondary: "sightline" },
      proposed: { primary: "Becoming", secondary: "Striving", reserve: "Metamorphosis", personal: null },
      signature: { name: "Die and Become", status: "spec", mechanism: "Convert a spent or failed effort into bounded growth toward the next attempt.", constraint: "The growth only applies to a different approach than the one that failed.", counters: ["Force repetition of the failed approach", "Deny the next attempt", "Punish the transition"] },
      ultimate: { name: "Walpurgis Night", status: "spec", mechanism: "Burn one night of striving into a single announced act.", constraint: "Goethe makes no other action that turn." ,
        play: { type: "nova", centre: "playerTarget", radius: 2, potency: 14, channel: "rubedo",
        text: "The night burns around the player's current target: a 14-potency burst in radius 2 around it. Allies are never hit. Goethe makes no other action that turn." } },
      identity: "Striving itself is the redemption; only the deed counts." },

    genghis_khan: { name: "Genghis Khan", trueForm: { sprite: "genghis-khan-true-form", name: "Genghis Khan · True Form", provisional: true,
      maxLFMul: 1.25, potencyMul: 1.15, pfRegenAdd: 0, revealEffect: { kind: "arrows", potency: 14 },
      traits: [
        { id: "rainOfArrows", name: "Rain of Arrows", text: "On reveal, 14 base damage to every enemy on the field." },
        { id: "theOpenSteppe", name: "The Open Steppe", text: "He fights where the enemy is thin: +25% maximum LF and +15% technique potency, and The Unoccupied Route hits a lone enemy harder." } ],
      technique: { id: "unoccupiedRoute", name: "The Unoccupied Route", kind: "isolate", cooldown: 2, range: 6, radius: 2, potency: 9, aloneBonus: 5, channel: "nigredo",
        text: "Rides down the most isolated enemy within 6 (the one with the fewest of its own side within 2): 9 base impact damage, +5 if it stands entirely alone. Every other turn." },
      text: "Dream Space reveals the Khan at the head of the horde: arrows for everyone, then the rider goes for whoever stands apart." },
      // MAX (Mala, 2026-11-09, R-20261109-14 hot build; MX2): "a large two tile sprite". Distributed mobility: a winged
      // rhino two tiles wide (east of him, else west; no room = the channel is refused, nothing spent), the shared Flight rule.
      maxForm: { sprite: "max-khan", name: "Genghis Khan · Winged Horizon MAX",
        maxLFMul: 1.2, potencyMul: 1.25, turnsMul: 2, size: { w: 2, h: 1 }, flies: true, revealEffect: { kind: "arrows", potency: 20 },
        traits: [
          { id: "wingedHorizon", name: "Winged Horizon", text: "The dream becomes the sky: twice the turns on the field, and the form outlives the dream, returning to the palace when its turns end. He rides a winged rhino two tiles wide, so he rises only where the tile east or west of him is open. He flies: +3 move, half the AP per step, and every step costs one move whatever the ground." },
          { id: "heavierRain", name: "Heavier Rain", text: "+20% maximum LF and +25% technique potency. On rising, 20 base damage to every enemy on the field." } ],
        technique: { id: "theCharge", name: "The Charge", kind: "isolate", cooldown: 2, range: 8, radius: 2, potency: 12, aloneBonus: 6, knock: 1, channel: "nigredo",
          text: "Charges the most isolated enemy within 8 of his body (the one with the fewest of its own side within 2): 12 base impact damage, +6 if it stands entirely alone, and a knock back of 1 tile unless it holds its ground. Every other turn." },
        ultimate: { name: "You Defended the Wrong Horizon", status: "spec", mechanism: "The approach nobody guarded: lion-fire down one open line.",
          constraint: "The line is announced when ordered; it runs toward the player's target, so enemies can step off it.",
          play: { type: "nova", shape: "line", length: 6, centre: "playerTarget", potency: 22, channel: "rubedo",
          text: "Lion-fire down a line of 6 tiles straight out from his body toward the player's current target (along the longer axis; east with no target): 22 base LF damage to every hostile on it." } },
        text: "The dream pours into the Khan and the rhino spreads its wings: twice the turns, a heavier rain of arrows, The Charge, and a line of lion-fire nobody defended." },
      source: "The Council; fictional game adaptation", attitude: "roaming", room: "council-genghis", pact: { call: { pf: 6, seeds: 50 }, duration: 3 }, realPerson: true,
      standIn: { primary: "pathway", secondary: "elasticity" },
      proposed: { primary: "Connectivity", secondary: "Momentum", reserve: "Dispersion", personal: null },
      signature: { name: "The Unoccupied Route", status: "spec", mechanism: "Use connected, unoccupied space to expand delegated deployment routes.", constraint: "Benefits diminish as forces concentrate together.", counters: ["Close routes", "Compress the arena", "Force a narrow confrontation"] },
      ultimate: { name: "You Defended the Wrong Horizon", status: "spec", mechanism: "Announce possible approach routes, privately commit actual routes, and resolve through those remaining open.", constraint: "Cannot invent or change committed routes after defensive responses." ,
        play: { type: "buff", radius: 3, status: { id: "openHorizon", moveAdd: 2, routeBudgetAdd: 2, duration: 2 },
        text: "Allies within 3 get +2 move and +2 routed-delivery reach for 2 turns." } },
      identity: "Distributed mobility makes comprehensive defense expensive." },

    zherm: { name: "Zherm, the Fungal Warrior", trueForm: { sprite: "zherm-true-form", name: "Zherm · True Form", provisional: true,
      maxLFMul: 1.25, potencyMul: 1.3, pfRegenAdd: 0,
      // Rage: resistance to every damage type but one. Citrinitas (propagation) is the gap: what spreads through a colony reaches all of it.
      passives: { channelDamageMul: { nigredo: 0.5, albedo: 0.5, rubedo: 0.5 } }, rageWeakness: "citrinitas",
      traits: [
        { id: "fungalRage", name: "Fungal Rage", text: "He rages for as long as the true form lasts: +30% technique potency, and half damage from impact, piercing and resonance. Propagation damage (Citrinitas) gets through in full." },
        { id: "colonyBody", name: "Colony Body", text: "+25% maximum LF." } ],
      technique: { id: "sporefall", name: "Sporefall", kind: "sporefall", cooldown: 1, range: 3, heal: 6, maxOnField: 3, rounds: 6,
        text: "Drops a mushroom on an open tile beside the most-hurt ally within 3 (or beside himself). A damaged unit that steps onto it eats it and recovers 6 LF; an unhurt one leaves it. Anyone can eat one, enemies included. Up to 3 on the field; each lasts 6 rounds. Every turn." },
      text: "Dream Space reveals Zherm in bloom: he rages (+30% potency, half damage from all but propagation) and seeds the ground with healing mushrooms." },
      source: "Fungal-themed D&D Barbarian build", attitude: "spreading", room: "fungal-grotto",
      pact: { call: { pf: 5, seeds: 40 }, duration: 4 },
      standIn: { primary: "diffusion", secondary: "resonance" },
      proposed: { primary: "Contagion", secondary: "Symbiosis", reserve: "Resilience", personal: null },
      signature: { name: "The Body Is a Colony", status: "spec", mechanism: "Distribute resources and bounded recovery capacity across vulnerable fungal nodes.", constraint: "Nodes require resource investment and valid exchange routes.", counters: ["Isolate nodes", "Destroy nodes", "Outpace resource return"] },
      ultimate: { name: "Nothing Here Is Only Me", status: "spec", mechanism: "Activate surviving nodes as one distributed organism.", constraint: "The entire active network becomes visible and targetable." ,
        play: { type: "nova", centre: "self", radius: 2, potency: 12, channel: "rubedo", allyHeal: 10,
        text: "The colony wakes: a 12-potency spore burst on hostiles within 2, and allies inside it heal 10 LF." } },
      identity: "Distributed survival exchanges concentrated strength for network dependence." },

    // The Raven (RAVEN.md rev 2 section 2; R1 data): Odin's Huginn and Muninn, thought and memory. `looks` (R5): it comes
    // walking or flying, picked at each call, and keeps that look in its true form (R-20261103-10, R-20261110-48: art only). chanceTraits rides with the Messenger
    // trait in R2 (Keel R7), not here.
    raven: { name: "The Raven", looks: ["raven", "raven-flying"],
      trueForm: { name: "The Raven · Huginn and Muninn", sprite: "raven", provisional: true,
        maxLFMul: 1.25, potencyMul: 1.15, pfRegenAdd: 1,
        traits: [{ id: "bothBirds", name: "Two Birds, One Mind",
          text: "Both birds are out in Dream Space: the bonuses above are theirs." }],   // R-20261103-10 vocabulary
        text: "Dream Space reveals Huginn and Muninn together: +25% maximum LF, +15% technique potency, +1 ΦF regeneration per turn." },
      source: "Norse myth (Odin's ravens Huginn and Muninn); fictional game adaptation", attitude: "analytical", room: "high-seat",
      standIn: { primary: "inference", secondary: "sightline" },
      proposed: { primary: "Retrieval", secondary: "Forecasting", reserve: "Indexing", personal: null },
      signature: { name: "What the Day Brought Back", status: "spec",
        mechanism: "The first time an effect on your side expires or is removed while the Raven is on the field, bring it back where it was at x0.6 strength for 1 turn.",
        constraint: "Only effects that existed this battle and ended within 2 rounds; never an ultimate; never a fallen unit; once per appearance.",
        counters: ["Remove the effect's prerequisite", "Act after the 2-round window", "Kill the Raven before the effect ends"] },
      ultimate: { name: "Thought and Memory", status: "spec",
        mechanism: "Fly out and come back: every harm already used in a hit this battle is remembered, and the allies' next steps are foreseen.",
        constraint: "Once per appearance; the damage half does nothing until a harm channel has been used in a hit this battle.",
        play: { type: "buff", radius: 3, status: { id: "thoughtAndMemory", resistSeenChannels: 0.7, moveAdd: 1, duration: 2 },
          text: "Allies within 3 take 30% less damage from every harm channel already used in a hit this battle, and move +1, for 2 turns. The Raven makes no other action that turn." } },
      pact: { call: { pf: 4, seeds: 35 }, duration: 3 },
      identity: "What was seen is not lost; it is carried back and handed on.",
      chanceTraits: [["messenger", 1]] },   // R2: the Raven always arrives holding Messenger

    // Familiar art wave FW1 (cursor-familiar-art-wave-spec; R-20261123-28, R-20261204-33): three callable stubs on cleared cuts.
    // tokenOnly: bought with a familiar token at the account's familiarGates level, never on the legacy level schedule
    // (benefitOrder stays as it is: tests/familiar-tokens.test.mjs pins it row for row). callEffect lands once when called
    // (summons.js applyCallEffect). FW2 (R-20261204-59): the Cat-Owl glides on its first turn, the Monkey steals a pickup before it
    // staggers, the Slug's call lays K2 slime and its walk leaves more (slimeBody). Still no true forms.
    // CO2 (claude-cat-owl-unlock-spec): the Cat-Owl is also earned by the nightReveal deed; Slug and Monkey stay token-only.
    cat_owl: { name: "Cat-Owl", sprite: "cat-owl", tokenOnly: true,
      source: "original familiar (cursor-cat-owl-cut)", attitude: "vigilant", room: "night-perch",
      standIn: { primary: "sightline", secondary: "stealth" },
      callEffect: { kind: "reveal", range: 3, glide: true, text: "When called: reveals concealed foes within 3 and leaves the nearest one Exposed until its next turn (hits from anyone but the Cat-Owl deal ×1.25). It glides in: it flies until the end of its first turn, over water and hazards." },
      signature: { name: "Eyes in the Dark", status: "spec",
        mechanism: "Whatever hides near the Cat-Owl is seen: when it is called, concealment within 3 ends and the nearest foe is left open.",
        constraint: "Once per call (a death's-door arrival is not a call); 3 tiles from where it lands; a foe out of range is not touched. The glide lasts only its first turn.",
        counters: ["Stay more than 3 tiles from where it lands", "Keep a body between", "Strike before the Exposed mark is used"] },
      ultimate: { name: "Silent Swoop", status: "stub",
        play: { type: "nova", centre: "playerTarget", radius: 1, potency: 12, channel: "nigredo",
          text: "A silent dive on the player's current target: a strike in radius 1 around it. The base is 12 potency: ×1.4 for the announced dive, and more after a right summon answer or a pact call." } },
      pact: { call: { pf: 4, seeds: 30 }, duration: 3 },
      identity: "Half cat, half owl: patient in the dark, and nothing hides from it for long." },
    magical_slug: { name: "Magical Slug", sprite: "magical-slug", tokenOnly: true,
      source: "original familiar (cursor-magical-slug-cut)", attitude: "protective", room: "glimmer-pool",
      standIn: { primary: "inertia", secondary: "diffusion" },
      traits: ["slimeBody"],   // FW2: K2's trait: every tile it walks off keeps slime for 3 rounds
      callEffect: { kind: "slime", range: 0, text: "When called: slime covers its landing tile and the open tiles beside it for 3 rounds; every step onto its slime costs any walker but the Slug 2 AP more (flyers and Gaia step free). Where it walks, it leaves more." },
      signature: { name: "Glimmer Trail", status: "spec",
        mechanism: "The slug's trail clings: it lands in a pool of slime, and every tile it leaves stays slick (Snail Knight K2's slime, R-20261204-33).",
        constraint: "The call's pool once per call (up to five tiles; off-board and blocked tiles take none); the trail only on foot; slime lasts 3 rounds and taxes its own side too.",
        counters: ["Step around the shine", "Act at range instead of moving", "Fly: slime only taxes feet"] },
      ultimate: { name: "Soothing Slime", status: "stub",
        play: { type: "heal", radius: 2, heal: 10, text: "Heals allies within 2. The base heal is 10 LF, 12 after a right summon answer or a pact call." } },
      pact: { call: { pf: 4, seeds: 30 }, duration: 3 },
      identity: "Slow, shining and kind: where it has been, things go gently." },
    monkey_companion: { name: "Monkey", sprite: "monkey-companion", tokenOnly: true,
      source: "original familiar (cursor-monkey-companion-cut; R-20261110-70 reopened for this callable row, R-20261123-31)", attitude: "playful", room: "monkey-swing",
      standIn: { primary: "deception", secondary: "timing" },
      callEffect: { kind: "disrupt", range: 2, steal: true, text: "When called: it snatches the nearest field item within 2 for its caller (if the caller has a free slot); with nothing to grab, the nearest foe within 2 is Staggered (1 less move while it lasts; Shock Eater forgets it)." },
      signature: { name: "Monkey Business", status: "spec",
        mechanism: "Called, the monkey grabs the nearest loose item for its caller; empty-handed, it bowls into the nearest foe and knocks it off its rhythm.",
        constraint: "Once per call; 2 tiles; one item or one Stagger, never both; a full pack means no grab; Shock Eater forgets the Stagger.",
        counters: ["Pick the items up first", "Stay more than 2 tiles away", "Carry Shock Eater"] },
      ultimate: { name: "Barrel of Monkeys", status: "stub",
        play: { type: "buff", radius: 2, status: { id: "barrelOfMonkeys", moveAdd: 1, duration: 2 },
          text: "Allies within 2 move +1 for 2 turns." } },
      pact: { call: { pf: 4, seeds: 30 }, duration: 3 },
      identity: "Quick hands, quicker feet, and never where you expect it." },

    // Gaia (Mala, 2026-10-26: "capture ritual for Gaia and her world form is her Max form"). Not a level unlock: a capture
    // ritual on the weakened Wounded Ground (engine/conditions.js ritualTick) unlocks her for later battles. She comes as the
    // Living Accord; the Dream Space reveals her true form (the Wounded Ground, on your side), and the MAX channel (as
    // Napoleon's: an open dream plus a full ultimate bar) raises her into the World Goddess for the rest of her stay.
    gaia: { name: "Gaia, the Living Accord", capturedOnly: true, sprite: "gaia-accord",
      trueForm: { sprite: "gaia-wounded", name: "Gaia · the Wounded Ground", provisional: true,
        maxLFMul: 1.3, potencyMul: 1.2, pfRegenAdd: 0,
        traits: [
          { id: "groundRemembers", name: "The Ground Remembers", text: "The wounds she carries are hers to use: +30% maximum LF and +20% technique potency." },
          { id: "earthenEmbraceTrait", name: "Earthen Embrace", text: "The ground closes on the densest knot of her enemies, every other turn." } ],
        technique: { id: "earthenEmbrace", name: "Earthen Embrace", kind: "battery", cooldown: 2, range: 4, radius: 1, potency: 12, channel: "nigredo",
          text: "The ground closes around the densest enemy cluster within 4: 12 base LF damage to every hostile within 1 of the aim point. Allies are never hit. Every other turn." },
        text: "Dream Space shows what Gaia is when the land is hurt: the Wounded Ground, on your side this time. +30% maximum LF, +20% potency, and Earthen Embrace." },
      maxForm: { sprite: "world-goddess", name: "Gaia · World Goddess MAX",
        maxLFMul: 1.25, potencyMul: 1.25, turnsMul: 2,
        traits: [
          { id: "gaiaStoodUp", name: "Gaia Stood Up", text: "The dream becomes the ground: twice the turns on the field, and the form outlives the dream, returning to the palace when its turns end." },
          { id: "theEarthSpeaksTrait", name: "The Earth Speaks", text: "+25% maximum LF and +25% technique potency. Earthen Embrace answers as The Earth Speaks." } ],
        technique: { id: "theEarthSpeaks", name: "The Earth Speaks", kind: "battery", cooldown: 2, range: 5, radius: 2, potency: 16, channel: "nigredo",
          text: "The ground says their names: 16 base LF damage to every hostile within 2 of the densest enemy cluster within 5. Allies are never hit. Every other turn." },
        ultimate: { name: "Tectonic", status: "spec", mechanism: "The whole ground answers at one point.", constraint: "Gaia makes no other action that turn.",
          play: { type: "nova", centre: "playerTarget", radius: 2, potency: 24, channel: "nigredo",
          text: "The ground rises under the player's current target: a 24-potency quake in radius 2 around it. Gaia makes no other action that turn." } },
        text: "The dream pours into Gaia and she stands up as the World Goddess: twice the turns, The Earth Speaks, and a form that outlives the dream." },
      source: "Boss of the wild types (bosses/boss-data.js), captured", attitude: "protective", room: "living-accord", pact: { call: { pf: 6, seeds: 60 }, duration: 4 }   /* provisional: Gaia wants her own ruling (Mala 2026-10-31) */,
      standIn: { primary: "succession", secondary: "berm" },
      proposed: { primary: "Succession", secondary: "Berm", reserve: "Swale", personal: null },
      signature: { name: "Keep the Conditions", status: "spec", mechanism: "Support scales with the land's condition.", constraint: "Wounded ground weakens the accord.", counters: ["Wound the land", "Break the living route"] },
      ultimate: { name: "Reconnect", status: "spec", mechanism: "Root seams bridge the fractures around her.", constraint: "Only near her.",
        play: { type: "nova", centre: "self", radius: 2, potency: 10, channel: "nigredo", allyHeal: 12,
        text: "Roots reconnect around Gaia: a 10-potency upheaval on hostiles within 2, and allies inside heal 12 LF." } },
      identity: "Reciprocal cooperation: powerful support governed by ecological conditions." },

    little_king: { name: "The Little King", trueForm: { sprite: "little-king-true-form", name: "The Little King · True Form", provisional: true,
      maxLFMul: 1.2, potencyMul: 1.15, pfRegenAdd: 0,
      passives: { hazardImmune: true },
      traits: [
        { id: "kingOfTheHeap", name: "King of the Heap", text: "His own court is a rubbish tip: he ignores every terrain-entry hazard, trash included." },
        { id: "pettyMajesty", name: "Petty Majesty", text: "+20% maximum LF and +15% technique potency." } ],
      // TODO (Mala, 2026-10-10): expand the trash mechanic. See docs/true-form-mechanics.md, "Trash: to expand".
      technique: { id: "royalRefuse", name: "Royal Refuse", kind: "trash", cooldown: 2, range: 4, potency: 9, channel: "nigredo", hazard: 3, spread: 1, rounds: 3,
        text: "Hurls trash at one enemy within 4: 9 base LF impact damage, and the target's tile and the open tiles beside it become Trash for 3 rounds (3 LF to anyone who enters, either side). Every other turn." },
      text: "Dream Space reveals the Little King on his heap: +20% maximum LF, +15% technique potency, immunity to hazards, and Royal Refuse." },
      source: "Glamour Bard/Warlock build; disguise and command theme", attitude: "deceptive", room: "masquerade-stage", pact: { call: { pf: 5, seeds: 45 }, duration: 3 },
      standIn: { primary: "deception", secondary: "selectivity" },
      proposed: { primary: "Signal", secondary: "Camouflage", reserve: "Hierarchy", personal: null },
      signature: { name: "You Already Recognized Me", status: "spec", mechanism: "An accepted disguised signal establishes a temporary channel for one restricted command.", constraint: "Maintain the disguise; commands cannot exceed declared channel permissions.", counters: ["Authenticate the source", "Reject reception", "Expose a contradiction"] },
      ultimate: { name: "All Rise for the Wrong King", status: "spec", mechanism: "Broadcast an identity claim through established channels; eligible recipients verify or accept a narrowly defined command.", constraint: "Provide a defensive verification window before command resolution." ,
        play: { type: "nova", centre: "self", radius: 3, effect: "stun", stunPoints: 15, guardResists: true,
        text: "All rise: enemies within 3 lose 15 action points. Guarding during the response window (verifying the claim) resists it." } },
      identity: "Borrowed authority depends on recognition and can be revoked." },

    // The Mosaic, the first tandem (Tandem T2b; R-20261115-03, R-20261115-15; muse-tandem-spirit-spec sections 4 and 6). A close
    // tandem of theme Collage: a figure of coloured tiles that is made of what it strikes. It has no palace room and no pact: only
    // the ordeal Trial (T2c) unlocks it, and the teaching scenario "Made of What It Strikes" lends it for one battle (lendSummons).
    // Rules in summons/tandem.js; hexagon, rule and numbers as Mala approved them (R-20261115-03).
    mosaic: { name: "The Mosaic",
      tandem: { user: "any", card: "tarotMosaic", leash: 2,
        sigil: { name: "Sigil of the Mosaic", maxLF: 5, text: "Start every real battle with +{n} maximum LF and +{n} current LF." },
        rule: "Made of what it strikes: each different foe it wounds lends it a tile, +1 potency on its later hits, up to 3 tiles (4 once it has climbed to clean).",
        price: "To stretch its leash to 4 tiles through its next turn, its user pays 4 LF, and must have more than 4 to pay it.",
        hexagon: { power: "A", speed: "C", leash: "E", stamina: "C", precision: "B", growth: "B" },
        lend: { max: 3, potency: 1 }, stretch: { lf: 4, leash: 4 }, reflect: { share: 0.5, max: 3 },
        answer: { matters: ["boss", "trial"], needs: ["hold", "end"] },
        // Tandem T6, its technique ladder (R-20261122-15, R-20261122-66): practiced from its Trial pass; clean = `foes` different foes wounded
        // in one battle without straining (it then carries cleanLendMax tiles); perfect = the same in a battle that matters (it also arrives
        // with perfectStartTiles tiles already lent). Rules in summons/tandem.js applyRung and summons/tandem-trial.js settle.
        ladder: { foes: 3, cleanLendMax: 4, perfectStartTiles: 1 },   // Tandem T5b, the Answer (R-20261122-14, R-20261122-59): Hold, End it
        fragments: ["Its leash is 2 tiles: past that, an order fails and it strains.",
          "Each different foe it wounds lends it a tile, up to 3 (4 once it has climbed to clean), and every tile adds to its later hits.",
          "Strain breaks its pattern: pulled past its leash, every tile falls away."],
        // Its Trial (T2c; R-20261115-03, R-20261115-42; summons/tandem-trial.js): an ordeal. Survive `rounds` rounds against it unbound.
        // A fail takes price.lf LF at the start of the next battle; a retry opens after `retryAfter` finished battles.
        trial: { kind: "ordeal", quality: "Endurance", rounds: 5, price: { lf: 10 }, retryAfter: 1, scenario: "theMosaicsOrdeal" } },
      source: "Tandem wing (the ordeal Trial, T2c)", attitude: "vigilant",
      standIn: { primary: "collage", secondary: "adjacency" },
      proposed: { primary: "Collage", secondary: "Adjacency", reserve: null, personal: null },
      signature: { name: "Made of What It Strikes", status: "spec", mechanism: "Each different foe it wounds lends it a tile; each tile adds to its later hits.",
        constraint: "A close tandem: it shares its wounds with its user, and strain sheds every tile.", counters: ["Pull it past its leash so it strains", "Hit it to hurt its user through the echo", "Stand together so it meets few different foes"] },
      ultimate: { name: "Grout and Glass", status: "spec", mechanism: "Every tile it carries bursts outward at once.", constraint: "Ordered within its leash, or it strains.",
        play: { type: "nova", centre: "self", radius: 1, potency: 16, text: "The Mosaic bursts: a shower of tiles on hostiles within 1 of it, 16 potency before the announce bonus." } },
      identity: "A whole made of borrowed pieces, close enough to its user to share its wounds." },

    // The Alchemical Homunculus, the second tandem (Tandem T3; R-20261115-03; muse-tandem-spirit-spec sections 4 and 8).
    // An automatic far tandem of theme Delegation: an alchemical construct that ranges up to 8 tiles from its creator.
    // It does not reflect damage to its user; instead, it executes a declared program chosen at call time from 1–3
    // instructions, visible to foes, rewritable once per user turn at the user's turn start.
    homunculus: { name: "The Alchemical Homunculus",
      tandem: { user: "any", leash: 8,
        rule: "Delegation: an automatic servant that ranges up to 8 tiles and executes its declared program without reflection.",
        price: "It cannot adapt mid-turn: its program is public to foes and can only be rewritten at its user's turn start.",
        hexagon: { power: "D", speed: "C", leash: "A", stamina: "B", precision: "C", growth: "B" },
        answer: { matters: ["boss", "trial"], needs: ["reach", "moreTurn"] },   // Tandem T5b, the Answer (R-20261122-14, R-20261122-59): Reach them, One more turn
        programs: [
          { id: "harryWeakest", name: "Harry the Weakest", text: "Pursue and strike the hostile unit with the lowest remaining LF." },
          { id: "guardUser", name: "Guard User", text: "Stay within 2 tiles of its user and strike any foe that comes that close." },
          { id: "distractCaster", name: "Distract Caster", text: "Target foes chanting, channeling, or holding highest ΦF." }
        ],
        fragments: [
          "Its leash is 8 tiles: an automatic far tandem that ranges across the field without reflecting damage to its user.",
          "It executes a declared program set at call time; its user can rewrite it only at the start of their own turn.",
          "Its program is visible to all: foes who observe it can read whom it will go after, and it cannot change orders until its master's turn."
        ] },
      source: "Tandem wing (the Alchemical Homunculus, T3)", attitude: "analytical",
      standIn: { primary: "delegation", secondary: "conjunction" },
      proposed: { primary: "Delegation", secondary: "Conjunction", reserve: null, personal: null },
      signature: { name: "Declared Instruction", status: "spec", mechanism: "Executes a public program set at call time; user can rewrite it once per turn.",
        constraint: "Program is visible to enemies and cannot adapt mid-turn.", counters: ["Read the program to predict its moves", "Lure it into hazardous terrain", "Counter the targeted ally or foe"] },
      ultimate: { name: "Prime Distillation", status: "spec", mechanism: "Channels alchemical force into a concentrated burst.", constraint: "Ordered within leash.",
        play: { type: "nova", centre: "self", radius: 2, potency: 15, text: "The Homunculus unleashes an alchemical surge on all foes within 2 tiles." } },
      identity: "A creature crafted of clay and quicksilver, bound to obey its declared instructions without reflecting harm to its creator." },

    // The Instar, the first 3-form molting tandem (Tandem T4; muse-tandem-spirit-spec sections 5A and 8).
    // A tandem of theme Succession and Plasticity that evolves through need-triggered molts across three forms:
    // Form I (Larva): 3-tile leash, no guard yet; molts when an ally falls in battle (witness).
    // Form II (Pupa): close 2-tile leash, carapace (-4 damage taken, never below 1) and the close echo; molts when its user drops below 25% LF (cornered).
    // Form III (Imago): 4-tile leash, flies (class-runtime.js isFlyer reads `winged`), +3 potency on wounded targets; final form (Growth E).
    instar: { name: "The Instar",
      tandem: { user: "any", card: "tarotInstar", leash: 3,
        sigil: { name: "Sigil of the Instar", ward: 8, text: "The first time each battle harm leaves you below half LF, gain a ward of {n} until your next turn. A stronger ward stays. Real battles only." },
        rule: "Larva: it keeps within 3 tiles of its user; outside them an order fails and it strains.",
        price: "To stretch its leash to 5 tiles through its next turn, its user pays 3 LF, and must have more than 3 to pay it.",
        hexagon: { power: "D", speed: "D", leash: "C", stamina: "B", precision: "C", growth: "A" },
        stretch: { lf: 3, leash: 5 },
        answer: { matters: ["boss", "trial"], needs: ["reach", "hold"] },   // Tandem T5b, the Answer (R-20261122-14, R-20261122-59): Reach them, Hold
        moltCondition: "witness",
        currentForm: 1,
        forms: [
          {
            form: 1,
            sprite: "instar-larva",
            name: "The Instar (Form I: Larva)",
            leash: 3,
            rule: "Larva: it keeps within 3 tiles of its user; outside them an order fails and it strains.",
            price: "To stretch its leash to 5 tiles through its next turn, its user pays 3 LF, and must have more than 3 to pay it.",
            hexagon: { power: "D", speed: "D", leash: "C", stamina: "B", precision: "C", growth: "A" },
            stretch: { lf: 3, leash: 5 },
            moltCondition: "witness",
            fragments: [
              "Its leash is 3 tiles: a larval spirit that clings close to its summoner.",
              "Witnessing an ally's fall shatters its larval form, triggering an irreversible molt into its pupal carapace.",
              "It is slow and fragile in this form, and nothing yet guards it: wound it now, before it molts."
            ]
          },
          {
            form: 2,
            sprite: "instar-pupa",
            name: "The Instar (Form II: Pupa)",
            leash: 2,
            rule: "Pupa: its carapace takes 4 off each hit it suffers (never below 1), and as a close tandem half of what it loses, at most 3 a hit, echoes to its user.",
            price: "To stretch its leash to 4 tiles through its next turn, its user pays 4 LF, and must have more than 4 to pay it.",
            hexagon: { power: "B", speed: "C", leash: "D", stamina: "A", precision: "C", growth: "B" },
            stretch: { lf: 4, leash: 4 },
            reflect: { share: 0.5, max: 3 },
            carapace: 4,
            moltCondition: "cornered",
            fragments: [
              "Its leash is 2 tiles: a hardened pupa with heavy chitin that sheds 4 damage from incoming hits.",
              "Close to its user, it shares half its wounds, at most 3 a hit; when its user drops below a quarter of their LF, it molts into its final form.",
              "Its armor is thick, but its reach is cramped: past 2 tiles from its user an order fails and it strains."
            ]
          },
          {
            form: 3,
            sprite: "instar-imago",
            name: "The Instar (Form III: Imago)",
            leash: 4,
            rule: "Imago: it flies (3 more move, half the AP a step, one move a step whatever the ground), and its hits on a wounded foe gain 3 potency.",
            price: "To stretch its leash to 6 tiles through its next turn, its user pays 5 LF, and must have more than 5 to pay it.",
            hexagon: { power: "A", speed: "A", leash: "C", stamina: "C", precision: "B", growth: "E" },
            stretch: { lf: 5, leash: 6 },
            winged: true,
            bonusPotency: 3,
            moltCondition: null,
            fragments: [
              "Its leash is 4 tiles: fully emerged on iridescent wings, it flies over any ground.",
              "Its growth is complete (Growth E): this is its final form and it will never molt again.",
              "It strikes hardest at a foe already wounded; a foe still unhurt takes nothing extra from it."
            ]
          }
        ],
        fragments: [
          "Its leash is 3 tiles: a larval spirit that clings close to its summoner.",
          "Witnessing an ally's fall shatters its larval form, triggering an irreversible molt into its pupal carapace.",
          "It is slow and fragile in this form, and nothing yet guards it: wound it now, before it molts."
        ],
        // Its Trial (T5a; R-20261121-29, R-20261121-31, R-20261121-33; summons/tandem-trial.js): an Answer Trial of Trust. It fights bound
        // beside its user from Form I; pass when it reaches Form `goal.form` within `rounds` rounds with both standing. A fail costs one
        // summon call at the next battle start (the summon called most recently, else the Raven); a retry opens after `retryAfter` battles.
        trial: { kind: "answer", quality: "Trust", rounds: 8, goal: { form: 3 }, price: { calls: 1 }, retryAfter: 1, scenario: "theInstarsAnswer" }
      },
      source: "Tandem wing (the Instar, T4; its Answer Trial, T5a)", sprite: "instar-larva", attitude: "vigilant",   // T5a: each form has its own sheet (instar-larva, -pupa, -imago; the claude-instar-*-cut shelves); applyForm sets the folder
      standIn: { primary: "succession", secondary: "plasticity" },
      proposed: { primary: "Succession", secondary: "Plasticity", reserve: null, personal: null },
      signature: { name: "Successive Ecdysis", status: "spec", mechanism: "Molts in stages when need conditions fire (witnessing ally fall, user cornered below 25% LF).",
        constraint: "Molts are strictly one-way; Form 3 is final.", counters: ["Defeat it in Form 1 before it molts", "Prevent ally defeats to deny its pupal molt", "Keep the user above 25% LF to prevent imago emergence"] },
      ultimate: { name: "Ecdysis Burst", status: "spec", mechanism: "The spirit bursts forth from its current shell in a wave of transformative force.", constraint: "Ordered within leash.",
        play: { type: "nova", centre: "self", radius: 1, potency: 16, text: "The Instar sheds force: a burst of transformative chitin on hostiles within 1 of it, 16 potency." } },
      identity: "A spirit that evolves through mortal necessity, shedding successive forms as danger deepens." },

    // The Roman Emperor (Roman Emperor S1, muse-roman-emperor-spec S1; Mala 2026-11-24: build S1, Decisions 1-4 keep, Decision 5 stand-ins).
    // Callable normal form; Dream Space reveals Marcus Aurelius (true form). MAX later (loop:1a1e302aea7). Art lands beside S1
    // (cursor-roman-emperor-cut roman-emperor folder, cursor-marcus-aurelius-cut greek-hero folder; both SURGERY, reinspection owed).
    roman_emperor: { name: "The Roman Emperor",
      sprite: "roman-emperor",   // the summon id is roman_emperor but the sheet folder is roman-emperor (gaia-accord precedent)
      trueForm: { sprite: "greek-hero", name: "Marcus Aurelius · True Form", provisional: true,
        maxLFMul: 1.3, potencyMul: 1.15, pfRegenAdd: 1,
        traits: [
          { id: "meditations", name: "Examined Campaign", text: "The examined campaign: +30% maximum LF, +15% technique potency, and +1 ΦF regeneration per turn." },
          { id: "stoicReserve", name: "Stoic Reserve", text: "What is up to us: he keeps his composure." /* softened at merge (Sternway IN, 1.3.578): the free first Guard has no code yet; slice S1b (R-20261124-09) restores it */ } ],
        // Meditations dispel is staged: kind "meditations" has no engine branch yet, so trueFormTechnique idles
        // (never fires, never lies); the dispel code is the named next slice. Range 3 is the designed reach.
        technique: { id: "meditations", name: "Meditations", kind: "meditations", cooldown: 2, range: 3,
          text: "Meditations: he pauses to reflect; no battle effect yet." /* softened at merge (Sternway IN, 1.3.578): the ally cleanse has no engine branch yet (summons.js idle); slice S1b restores it */ },
        text: "Dream Space reveals Marcus Aurelius: +30% maximum LF, +15% technique potency, +1 ΦF regeneration per turn." },
      source: "The Council; fictional game adaptation", attitude: "sovereign", room: "senate", realPerson: true,
      pact: { call: { pf: 6, seeds: 60 }, duration: 4 },
      // standIn secondary is inertia, not the spec's austerity: austerity is proposed-only in graph-data.js (not a live
      // content.js concept, so the roster gate fails). Inertia holds ground and resists displacement, the closest live
      // concept; revisit when austerity graduates. Proposed concepts wait on Mala (Decision 5: stand-ins for S1).
      standIn: { primary: "boundary", secondary: "inertia" },
      signature: { name: "Pax Romana", status: "spec", mechanism: "Declare the battlefield under Roman peace: enemies pay 5 AP on every technique until the Emperor's next turn, and the Emperor also pays it.", constraint: "Ends early if he is defeated or leaves.", counters: ["Wait it out", "Force him out", "Fight basic-only that turn"] },
      // Pax Romana play ships in S1 (Decision 4 approved verbatim; the repo gate needs a playable ultimate per summon).
      // The tax half stays spec; SPQR's home (true-ultimate row) is S2 with T3/T4.
      ultimate: { name: "Pax Romana", status: "spec", mechanism: "A declared peace both sides pay into: the playable buff below ships now; the AP tax and the SPQR chorus stay spec.", constraint: "Restriction also binds its owner.",
        play: { type: "buff", radius: 3, status: { id: "paxRomana", damageTakenMul: 0.7, duration: 2 },
        text: "Allies within 3 take 30% less damage for 2 turns." } },
      identity: "Law only works when the lawgiver obeys it." },
  };

  // Mala's implementation notes, verbatim intent.
  const implementation = {
    exclusivity: "NPC traits grant access to signature compositions.",
    mechanics: "Use shared operators, explicit prerequisites, and bounded effects.",
    counterplay: "Every signature must expose an understandable price and counter.",
    personal_concepts: "Implement as operator compositions, not arbitrary matchup overrides.",
    ultimate_announcements: "Reveal target or area and timing before accepting defensive responses.",
  };

  return { rules, attitudes, summons, implementation, ultimateTypes, azizaStage, azizaStageLine };
});
