"use strict";
// Read-only presentation of public combat conditions. Counts come from engine state, never icon filenames.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatStatus = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFINITIONS = {
    stance: { name: "Stance", text: "S", color: "#cfe3ff", help: "Halves attacks on the one line it covers, until it is changed or lost." },
    guard: { name: "Guarding", text: "G", color: "#9ad1ff", help: "Reduces incoming LF damage until the guard expires." },
    ward: { name: "Warded", help: "Stored protection absorbs incoming damage; hits spend it." },
    stun: { name: "Stunned", text: "S", color: "#f08c83", icon: "stun", help: "Removes action points at the next turn start, then clears. It does not skip the whole turn." },
    poison: { name: "Poison", text: "☠", color: "#a6d85c", icon: "poison", help: "Loses LF and action points at each turn start. Clears after its remaining ticks; poison alone cannot finish a unit." },
    burning: { name: "Burning", text: "B", color: "#f4a261", icon: "burn", help: "Fire damage at turn start while burning. No fixed duration is recorded." },
    wrapped: { name: "Wrapped", text: "W", color: "#c9b27c", icon: "stun", help: "Binding Wraps: from its next turn it cannot move or dodge, for one turn." },
    infected: { name: "Infected", text: "I", color: "#d85c7a", icon: "bleed", help: "Loses 3 LF per infection tick. Healing clears the infection." },
    seedLodge: { name: "Lodged seeds", text: "✿", color: "#a6d85c", icon: "regrow", help: "Each lodged seed sprouts for damage at the next turn start, then clears." },
    propagule: { name: "Propagule", text: "🌱", color: "#7cc96b", icon: "regrow", help: "A viviparous propagule ripens over two of the mangrove's turns, then drops into nearby shallow water or dry ground as a young mangrove." },
    soothed: { name: "Soothed", text: "z", color: "#b8a6e8", icon: "sleep", help: "Hostile actions are unavailable. Clears at the stated turn end, or when harm to its side breaks the soothing." },
    asleep: { name: "Asleep", text: "Z", color: "#9aa0ae", icon: "sleep", help: "Fast asleep after three pets. Unpettetable; nothing disturbs him." },
    inebriated: { name: "Inebriated", text: "?", color: "#e9c46a", icon: "confuse", help: "The turn's action-point budget is halved while inebriated." },
    parry: { name: "Rebound armed", text: "R", color: "#f4a261", help: "Can catch an eligible incoming delivery. Remains hidden from enemies until disclosed." },
    membrane: { name: "Membrane", text: "M", color: "#8fb3ff", help: "A selective membrane affects eligible deliveries until it expires or ruptures." },
    recovery: { name: "Recovery", help: "Treatment advances at the patient's turn start. Damage interrupts it unless treatment is held through one disturbance." },
    entangled: { name: "Entangled", help: "Tangled growth: movement reduced while it holds. With no movement left, no dodge either." }, rooted: { name: "Rooted", help: "No moving and no dodging while the binding holds." },
    stagger: { name: "Staggered", help: "Knocked off stride by a fall: −1 movement while it lasts." }, silenced: { name: "Silenced", help: "That harm channel is refused until your next turn — and no singing." }, choked: { name: "Choked" },
    nigariSlow: { name: "Slowed (nigari)", help: "The Tofu Archer's first shot set like curd: −1 movement until the end of your next turn." },
    reagentSlow: { name: "Slowed (reagent)", help: "A Marine Chemist's Reagent Beam caught you on wet ground: −1 movement until the end of your next turn." },
    sampleTray: { name: "Smells the tofu", help: "The Tofu Yokai's tray: while you stay next to it and until you walk, jump or climb, your next attack must include it (through the end of your next turn)." },
    slowStart: { name: "Slow start", help: "Slow off the mark: movement halved while it lasts." },
    slimed: { name: "Slimed", help: "Slimed: movement halved; every action costs half again as much." }, grounded: { name: "Grounded", help: "Wet wings: a grounded flyer walks until dry." }, held: { name: "Held", help: "No listed freedoms while the hold lasts, and no dodge if it takes your movement. Get out of its reach (or a gaze's sight), hit a clinch or chain holder with Resonance, or wait it out." },
    takeRoot: { name: "Rooted", help: "Roots down: forced movement refused while it holds." }, counterHold: { name: "Counter Hold", help: "Holding the clinch: the first dodged contact attack is answered." }, hometown: { name: "Hometown Decision", help: "The town answers: every enemy that damages it is answered." },
    scramble: { name: "Scrambling", help: "Hurt and running: +2 movement and swing-free steps until your next turn." },
    moveAdd: { name: "Movement boosted", help: "Stride lengthened: movement increased while it lasts." }, rangeBuff: { name: "Range enhanced", help: "Eyes up: line techniques reach farther." }, hyphalNet: { name: "Netted", help: "Caught in a Hyphal Net: it cannot walk on its next turn. Jumps and pushes still move it." }, lockMove: { name: "Movement locked", help: "Pinned: no movement and no dodge until your next turn." },
    sharedBurden: { name: "Shared burden", help: "Incoming damage is shared with other protected group members." },
    lawsProtection: { name: "The King's Law", help: "Reduces incoming damage while the protection holds." },
    rememberedThreats: { name: "Remembered threats", help: "Resists damage channels already used in this encounter." },
    routeBudget: { name: "Route extended", help: "The long way round: routed techniques run farther." }, catharsis: { name: "Catharsis", help: "Catharsis: techniques land harder while the feeling holds." },
    attention: { name: "Focused", help: "Attacks on the one target ×1.5, ignoring cover and parries — but anyone else hits you ×1.25. A feint or resonance pulse breaks it." }, tippingPoint: { name: "Tipping point set", help: "Crossing below half LF — or a resonance hit — triggers the mark." },
    grappled: { name: "Grappled", help: "Cannot move or dodge; Break hold frees you. A hold breaks when either unit is moved by anything but its own Move, Jump or Climb (a shove, pull, throw, dash, swap, teleport or dodge)." },
    cornerAdvice: { name: "Corner advice", help: "Someone talks you through it: Strikes hit harder through your next turn." }, exposed: { name: "Exposed", help: "Exposed: incoming damage ×1.25 until your next turn." },
    titanSlow: { name: "Slowed", help: "The Limb gun locked up the big body: half its action points next turn. Letting it go ends this." },
    immovable: { name: "Immovable", help: "Set: forced movement cancelled, Nigredo · impact −20%. Slows you after." }, anchor: { name: "Anchored", help: "Anchored: the next forced displacement is cancelled. Damage is not reduced." }, constrained: { name: "Held" }, prone: { name: "Prone", help: "On the floor: you cannot move until your next turn start." }, foldedAway: { name: "Folded Away", help: "In the Clown's pocket: off the board until they pop you adjacent, or until the Clown is Stunned." },
    tauntProtection: { name: "Braced against a taunt", help: "Braced against the taunt's source: their damage reduced." }, afraid: { name: "Afraid" }, standDown: { name: "Standing down" },
    truce: { name: "Truce" }, hospitalityRejected: { name: "Hospitality rejected", help: "A guest refused the meal. For two rounds his stations sharpen nothing, his free preparation is off and he cannot call a Welcome." },
    guestRight: { name: "Guest Right", help: "Resists 4 damage once a round (not from the host) and heals 2 at each turn end, for 2 outside rounds." },
    trapped: { name: "Trapped", help: "No way off the set but through: the only exits are CUT, ruin, or the twelfth take." },
    malnote: { name: "Blessing of Malnote", help: "+1 move, ×0.85 damage taken." },
    ambush: { name: "Ambush set", help: "Anyone ending a move closer before your next turn is hit." },
    stillStance: { name: "Still Stance", help: "Held Breath: each turn you end without moving banks 1 Stillness (Deep Rest: from the second still turn); Strikes +1. A shove or a spread breaks it." },   // Ma (five concepts M1)
    bleed: { name: "Bleeding", help: "Loses LF at each turn start until the bleeding stops." },
    bloodyHands: { name: "Bloody Hands", help: "Carrying a foe's blood: spend it on a blood rite step for no LF." },
    overwatch: { name: "Overwatch", help: "Watching: the first foe to step in range eats a snapshot. No Guard or dodge while watching." },
    cushion: { name: "Cushioned", help: "Someone is ready to catch you: Nigredo hits softened while uses last." },
    cyphPocket: { name: "Pocketed bar", help: "A pocketed bar: perform it at full strength with no second fee." },
    detained: { name: "Detained", help: "Detained: no actions and no dodge until the hold ends." },
    crownEntranced: { name: "Entranced", help: "Entranced: you cannot attack until the hold ends. Moving, Guard and support stay open." },
    warpRun: { name: "Alcubierre Run", help: "A straight line is named and cannot be changed. The caster lands at the start of their next turn; the three tiles beyond take a Bow Shock. Shoving or defeating the caster first collapses it." },
    domeHarmonic: { name: "Dome Harmonic", help: "Each foe's first attack on her each round misses (an echo pops; no tile is placed). Area and field still find her." },
    dread: { name: "Dread-marked", help: "The visage marked you: a strike while fleeing lands ×2 (coup de grace), consuming the mark." },
    soaked: { name: "Soaked", text: "≈", color: "#5fa8d3", help: "Sinkerfruit: water damps the fruit's power for a turn: no fruit technique, no ΦF regen, damage taken ×1.25." },
    drowning: { name: "Drowning", help: "A non-swimmer in water: −8 LF at each turn start. Reach dry ground." },
    entranced: { name: "Entranced", help: "Entranced: friend and foe read swapped until it clears." },
    establishedGuard: { name: "Holding the ground", help: "Stood still and set: the next shield-side hit reduced. Moving resets it." },
    fulcrum: { name: "Braced", help: "Braced on a support: leverage throws are armed. Moving loses it." },
    fullChord: { name: "Full Chord", help: "The siege hymn: nearby allies knit, nearby enemies bleed, at each of the singer's turn starts." },
    oath: { name: "Oath", help: "Sworn in public, two terms: stand fast (no retreat) and keep faith (a ward stays above half). Kept, it feeds Smite and the aura; broken, those gifts end until you swear again." },
    hands: { name: "Hands", help: "A finite store of mercy: Lay on Hands heals up to 10 LF at a time from this pool, for the battle." },
    hymn: { name: "Hymn of the Oath", help: "The oath sung aloud: nearby allies knit and nearby foes burn at each of the singer's turn starts, stronger while the oath holds." },
    heldTones: { name: "Holding tones", help: "Named tones held: verses hit harder per tone, and nearby allies knit at your turn starts. Damage or distance breaks the hold." },
    imaginedRehearsal: { name: "Rehearsed", help: "Rehearsed the summon: extra hints toward the imagined form." },
    inputFilter: { name: "Filtering", help: "Filtering one harm channel: other channels hit softer, and a matching Typed Channel silences." },
    christmasDebt: { name: "In his debt", text: "$", color: "#f08c83", help: "Owed to the Christmas Villain: the next hit that hurts this fighter costs this much more, and then the debt is paid. It is void if he falls." },
    intercept: { name: "Covered", help: "Someone stands ready to step between you and the next hit." },
    maidProtected: { name: "Maid's protection", help: "The maid's protection: the next incoming hit lands ×0.5." },
    onePossession: { name: "One Possession", help: "Damage focused on its one mark." },
    order: { name: "Under orders", help: "A standing order names one target: attacks there hit harder, everything else obeys the obsolete plan." },
    quarry: { name: "Marked quarry", help: "Marked as quarry: the hunter's shots land harder on you." },
    petrified: { name: "Petrified", help: "Turned to stone: immune to all damage, but cannot act, move or dodge." },
    marked: { name: "Marked", help: "Marked by a gaze: the gazer's sight-line techniques are armed on you." },
    verse: { name: "Held verse", help: "A drawn line, already paid for: deliver it or discard it." },
    woozy: { name: "Woozy", text: "~", color: "#c9b3e8", help: "Surgery anaesthetic: fewer action points at each turn start and ability damage reduced, until it wears off." },
    disheartened: { name: "Disheartened", text: "↓", color: "#9aa0ae", help: "After a failed trial: ΦF recovery is hindered by 10% for this battle." },
    whatIf: { name: "What If", help: "The kit is a draft: every basic may be played as another known basic." },
    commandment: { name: "Commandment", help: "Techniques of this delivery inside the ring cost +15 AP and go on the ledger." },
    outlaw: { name: "Outlaw", help: "Marked by the law: the marker's Statutes follow this unit everywhere; under a Warrant, every technique it casts costs +15 AP; Judgment counts it guilty." },
    contempt: { name: "In Contempt", help: "Slowed 1, and a Warrant's next justice deals 3 more. It ends with the Outlaw mark." }
  };
  const finite = (n) => typeof n === "number" && Number.isFinite(n);
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  // Heirlooms II HW1 (R-20261203-47): a held song shows as "Playing". Read through workshop/instruments.js holding(),
  // which never sweeps or writes; callers that have the battle state pass it as `state`.
  const lawRules = () => (typeof module === "object" && module.exports ? require("./law/law.js") : (typeof self !== "undefined" ? self : globalThis).ConceptCombatLaw) || null;
  const instruments = () => (typeof module === "object" && module.exports ? (() => { try { return require("./workshop/instruments.js"); } catch { return null; } })() : (typeof self !== "undefined" ? self : globalThis).ConceptCombatWorkshopInstruments) || null;
  function rows(a, { showParry = false, showAmbush = false, actors = null, content = null, state = null } = {}) {
    const out = [];
    const who = (id) => actors?.[id]?.name || null;
    const ability = (id) => content?.abilities?.[id]?.name || id;
    for (const [key, def] of Object.entries(DEFINITIONS)) {
      const value = a?.status?.[key]; if (!value || (key === "parry" && !showParry) || (key === "ambush" && !showAmbush)) continue;
      if ((key === "silenced" || key === "bleed") && finite(value.until) && value.until < a.ownerTurns) continue;   // spent: the effect gate and the tick both read `until`, so the card must too
      if (key === "commandment" && !value.borne && (!a.aura || a.aura.effect !== "commandment")) continue;
      if (key === "commandment" && value.borne && finite(value.until) && value.until < a.ownerTurns) continue;
      if (key === "outlaw" && finite(value.until) && value.until < (a.ownerTurns || 0)) continue;
      if (key === "contempt" && !lawRules()?.contemptOn(a)) continue;
      const row = { key, ...def, detail: "", help: def.help || "", count: null };
      if (key === "overwatch" && value.source === "heldFire") Object.assign(row, { name: value.label, help: value.tiles ? `One shot (${value.potency}) waits on ${value.tiles.map((q) => `(${q[0]},${q[1]})`).join(" and ")}: it fires at the first foe they can see who chooses to step there. A foe seen late takes less. Moving gives it up. Guard and dodge stay open.` : `One shot (${value.potency}) waits for ${value.foes?.length > 1 ? "the foes they spared" : "the foe they spared"}: it fires if that foe attacks them from within ${value.range}, or steps within ${value.radius}. Moving gives it up. Guard and dodge stay open. A foe seen late takes less.` });   // Aya Kisaragi AK1
      if (key === "poison") {
        if (finite(value.turnsLeft)) { row.count = value.turnsLeft; row.detail = plural(value.turnsLeft, "turn") + " left"; }
        if (finite(value.lf) && finite(value.apLoss)) row.help += ` Each tick: −${value.lf} LF, −${value.apLoss} AP.`;
      }
      if (key === "propagule") {
        const grown = finite(value.grown) ? value.grown : 0, need = finite(value.need) ? value.need : 2;
        row.count = grown;
        row.detail = grown >= need ? "ripe" : `growing ${grown}/${need}`;
      } else if (key === "infected" && finite(value)) { row.count = value; row.detail = plural(value, "tick") + " left"; }
      else if (key === "burning" && finite(value)) row.detail = `${value} LF / turn`;
      else if (key === "stun" && finite(value.points)) row.detail = `${value.points} AP at next turn start`;
      else if (key === "seedLodge" && finite(value.count)) { row.count = value.count; row.detail = plural(value.count, "seed"); if (finite(value.damage)) row.help += ` ${value.damage} damage per seed.`; }
      else if (key === "ward" && finite(value.protection)) row.detail = `${value.protection} protection`;
      else if (key === "stance" && value.line) row.detail = `${value.label}, the ${value.line} guard`;
      else if (key === "guard" && finite(value.multiplier)) row.detail = `${Math.round((1 - value.multiplier) * 100)}% LF reduction`;
      if (key === "recovery" && finite(value.stage)) row.detail = `Stage ${value.stage}${value.held ? " · held through one disturbance" : ""}`;
      if (key === "scramble") row.detail = `+${value.amount} move`;
      if (["moveAdd", "rangeBuff", "routeBudget"].includes(key) && finite(value.amount)) row.detail = value.amount < 0 ? `−${-value.amount} move` : `+${value.amount}`;
      if (key === "moveAdd" && finite(value.amount) && value.amount < 0) { row.name = "Movement slowed"; row.help = "Heavy steps: movement reduced while it lasts."; row.kind = "limit"; }
      if (key === "held" && value.gaze) row.help = "No listed freedoms while the gaze holds, and no dodge if it takes your movement. Break the sight line (berm, wall, smoke, a reflection) or wait it out.";
      if (key === "entangled" && finite(value.lostMove)) row.detail = `−${value.lostMove} move`;
      if (key === "silenced" && value.channel) row.detail = String(value.channel);
      if (key === "held" && Array.isArray(value.freedoms)) row.detail = `${who(value.by) || "held"}: no ${value.freedoms.join(" / ")}`;
      if (key === "catharsis" && finite(value.potencyMul)) row.detail = `×${value.potencyMul}`;
      if (key === "attention" && value.target) row.detail = `on ${who(value.target) || value.target}`;
      if (key === "tippingPoint" && finite(value.potency)) row.detail = `${value.potency} Albedo`;
      if (key === "tauntProtection" && finite(value.multiplier)) row.detail = `×${value.multiplier}`;
      if (key === "cornerAdvice" && finite(value.mul)) row.detail = `Strikes ×${value.mul}`;
      if ((key === "lawsProtection" || key === "rememberedThreats") && typeof value.label === "string" && value.label) row.name = value.label;   // R3: only summon ultimates write these two; the chip names the buff that gave it (Pax Romana, Thought and Memory)
      if (key === "lawsProtection" && finite(value.multiplier)) row.detail = `×${value.multiplier}`;
      if (key === "rememberedThreats" && finite(value.multiplier)) row.detail = `×${value.multiplier}`;
      if (key === "ambush" && finite(value.potency)) row.detail = `${value.potency} Albedo on approach`;
      if (key === "woozy") { row.detail = [finite(value.apLoss) ? `−${value.apLoss} AP` : "", finite(value.damageMul) ? `ability damage ×${value.damageMul}` : "", finite(value.left) ? plural(value.left, "turn") + " left" : ""].filter(Boolean).join(", "); if (finite(value.left)) row.count = value.left; }
      if (key === "disheartened" && finite(value.regenMul)) row.detail = `ΦF recovery ×${value.regenMul}`;
      if (key === "bleed" && finite(value.drain)) row.detail = `−${value.drain} LF / turn`;
      if (key === "cushion") row.detail = [finite(value.mul) ? `×${value.mul}` : "", finite(value.uses) ? `${value.uses} left` : ""].filter(Boolean).join(", ");
      if (key === "cyphPocket" && value.id) row.detail = ability(value.id);
      if (key === "verse") row.detail = value.id ? ability(value.id) : Array.isArray(value.choices) ? `${value.choices.length} lines to choose` : "";
      if (key === "oath") row.detail = value.broken ? "broken" : value.ward ? `ward: ${who(value.ward) || value.ward}` : "sworn alone";
      if (key === "hands" && finite(value.pool)) row.detail = `${value.pool}/${value.max ?? 30}`;
      if (key === "heldTones" && finite(value.count)) { row.count = value.count; row.detail = plural(value.count, "tone"); }
      if (key === "order" && value.target) row.detail = `${who(value.target) || value.target}${finite(value.mul) ? ` ×${value.mul}` : ""}`;
      if (key === "quarry" && value.by) row.detail = `hunted by ${who(value.by) || value.by}`;
      if (key === "establishedGuard" && finite(value.mul)) row.detail = `next shield-side hit ×${value.mul}`;
      if (key === "inputFilter" && value.channel) row.detail = String(value.channel);
      if (key === "christmasDebt" && finite(value.amount)) {
        row.count = value.amount;
        row.detail = `+${value.amount} on the next hit that hurts`;
        // Read the current allowance, not the one at billing. A Tallyman loan can use it first.
        const by = (actors || state?.actors)?.[value.by];
        const left = Math.min(2, Math.floor(a.perkMods?.ranks?.cycleBreaker || 0)) - (a.cycleBreakerUsed || 0);
        if (left > 0 && (!by || (by.boss === "christmasVillain" && by.side !== a.side))) {
          row.detail = `+${value.amount} · Cycle Breaker may cancel it`;
          row.help = "If Cycle Breaker has a use left when this debt comes due, the hit deals no extra damage. The debt vanishes if the Christmas Villain falls.";
        }
      }
      if (key === "intercept" && value.by) row.detail = `${who(value.by) || value.by}${finite(value.uses) ? `, ${value.uses} left` : ""}`;
      if (key === "onePossession" && finite(value.multiplier)) row.detail = `×${value.multiplier} on its mark`;
      if (key === "imaginedRehearsal" && finite(value.hints)) row.detail = `+${value.hints} hints`;
      if (key === "commandment") {
        if (value.named) row.name = `Commandment · ${value.named}`;
        row.help = value.borne
          ? "Techniques of this delivery within 2 tiles of the bearer cost +15 AP and go on the ledger."
          : "Techniques of this delivery inside the ring cost +15 AP and go on the ledger.";
        if (value.borne && finite(value.until)) {
          const left = Math.max(0, value.until - (a.ownerTurns || 0));
          row.count = left;
          row.detail = left > 0 ? plural(left, "turn") + " left" : "this turn";
        }
      }
      if (key === "contempt" && !value.justiceAdd) row.help = "Slowed 1. It ends with the Outlaw mark.";   // the +3 is spent
      if (key === "outlaw" && value.justice) row.help += ` Each turn it uses a technique or attacks, justice deals 3 plus its breaches, up to ${lawRules()?.LAW.warrant.justiceCap ?? 10}.`;
      if (key === "outlaw" || key === "contempt") {
        const byName = who(value.by) || value.by;
        if (byName && key === "outlaw") row.name = `Outlaw · by ${byName}`;
        if (finite(value.until)) {
          const left = Math.max(0, value.until - (a.ownerTurns || 0));
          row.count = left;
          row.detail = left > 0 ? plural(left, "turn") + " left" : "this turn";
        }
      }
      if (key === "soothed" && finite(value.throughTurn)) row.help += ` Ends after this unit's turn ${value.throughTurn}.`;
      if (key === "inebriated" && finite(value.expiresAt)) row.help += ` Clears at this unit's turn ${value.expiresAt + 1} start.`;
      // Timed barriers use their caster's owner-turn clock; never substitute the target's clock.
      if (!["soothed", "inebriated"].includes(key) && finite(value.expiresAt)) {
        const owner = value.owner === a.id ? a : actors?.[value.owner];
        const clock = owner ? (value.owner === a.id ? "this unit" : owner.name) : null;
        if (clock) row.help += ` Expires at ${clock}'s turn ${value.expiresAt} start.`;
      }
      out.push(row);
    }
    const song = state && instruments()?.holding?.(state, a);
    if (song) {
      const item = String(song).split(">")[0], nm = item.charAt(0).toUpperCase() + item.slice(1);   // the strings are named by their id (technique-parts.js INSTRUMENT_NAME)
      out.push({ key: "playing", name: "Playing", text: null, color: null, icon: null, count: null, detail: nm,
        help: "Holding a prepared song: every hit that costs LF rolls concentration, and a failed roll stops the music, losing the Tune charge and any held memory." });
    }
    // Exile tenancy (T0a): her row on the host's card. The line reads the same constants as account/tenancy.js trackerLine.
    if (a?.tenant && a.tenant.hostId === a.id) {
      const t = a.tenant, ex = content?.rules?.tenancy?.exiles?.[t.id]?.name || t.id, pw = content?.abilities?.[t.power]?.name || t.power;
      out.push({ key: "tenant", name: `Coherence ${t.coherence} (${t.label})`, text: null, color: null, icon: null, count: null,
        detail: t.lent ? `${ex} · ${pw} ${t.uses}/${t.usesMax}` : `${ex} · lends nothing yet`,
        help: `${t.lent ? `${ex} lodges with you and lends ${pw}${t.rentDue ? "; her keep is your first Guard this battle" : ""}.` : `${ex} lodges with you. She lends her power from Coherence 20 (Guest).`}${t.last ? ` Last movement: ${t.last.delta >= 0 ? "+" : ""}${t.last.delta} (${t.last.reason}).` : ""}` });
    }
    // Soul band (gemini-soul-damage-astral-rework-spec SA1): the card names the fighter's soul tier.
    // Card and hover share the public tier. Exact soul values stay in the Cipher reveal (R-20261217-49).
    if (a && !a.soulless && finite(a.maxSoul) && a.maxSoul > 0 && finite(a.soul)) {
      const frac = a.soul >= a.maxSoul ? 1 : Math.max(0, a.soul) / a.maxSoul;
      const band = frac <= 0 ? "husk" : frac < 0.34 ? "hollowing" : frac <= 0.66 ? "frayed" : "steady";
      const names = { steady: "Soul steady", frayed: "Soul frayed", hollowing: "Soul hollowing", husk: "Empty husk" };
      const helps = {
        steady: "A steady soul fights at full strength.",
        frayed: "A frayed soul strikes ×0.85 and starts turns −5 AP.",
        hollowing: "A hollowing soul strikes ×0.70, starts turns −10 AP and regains 1 less ΦF. Its walking budget drops by 1 point, to a minimum of 1 unless something holds it.",
        husk: "An empty husk cannot act and does not hold the battle open.",
      };
      out.push({ key: "soulBand", name: names[band], text: null, color: null, icon: null, count: null, kind: band === "steady" ? "protect" : "harm",
        detail: null, help: helps[band] });
    }
    // True Super Speed (rules.trueSpeed): the engine keeps a.speedState in step with the rule (engine/conditions.js speedSync).
    if (a?.speedState === "blur") out.push({ key: "blur", name: "Blur", text: null, color: null, icon: null, count: null, detail: a.secondBeat?.ap > 0 ? "second beat to come" : a.beatNo === 1 ? "second beat" : "",   // SS4 (engine/turns.js splitBeat, beatTurn)
      help: `Half-price steps, and water does not slow them.${a.secondBeat?.ap > 0 ? ` ${a.secondBeat.ap} action points wait in the second beat, before their next turn.` : a.beatNo === 1 ? " This is the second beat: half a turn, no turn-start upkeep." : ""}` });
    if (a?.speedState === "friction") out.push({ key: "friction", name: "Friction", text: null, color: null, icon: null, count: null, detail: "", help: "Slowed: no blur until it ends." });
    // OH1: standing on the ground an Orgonite tower covers (orgonite.js inField). `pip` draws it on the board as a small gold diamond.
    const OG = globalThis.ConceptCombatOrgonite || (typeof module === "object" && module.exports ? require("./orgonite/orgonite.js") : null);
    if (OG && state?.arena && !a?.defeated && OG.inField(state.arena.objects, a.x, a.y)) out.push({ key: "orgoniteField", name: OG.COPY.standing, text: "◆", pip: true, color: "#ffd76a", icon: null, count: null, detail: "", help: OG.COPY.standingHelp });
    // Ritual feedback (Muse-2's RITUAL_FEEDBACK.md, built by Lantern 2026-10-19): the chant rides the marker rail with its
    // turns left, and a creature held by someone's chant says so. Capture rituals keep a.ritual, not a status.
    if (a?.ritual) out.push({ key: "chant", name: "Chanting", text: "✦", color: "#e8c85a", icon: null, count: finite(a.ritual.turnsLeft) ? a.ritual.turnsLeft : null,
      detail: finite(a.ritual.turnsLeft) ? plural(a.ritual.turnsLeft, "turn") + " left" : "", help: "Holding a capture chant. Damage can break it; moving ends it." });
    if (actors && Object.values(actors).some((u) => u && !u.defeated && u.ritual?.monsterId === a?.id))
      out.push({ key: "held", name: "Held", text: "◎", color: "#dfe8f0", icon: null, count: null, detail: "in a capture chant", help: "Held in stasis by a capture chant: it can't act, and nothing can hit it until the chant ends." });
    for (const [zone, label] of [["head", "Head"], ["arms", "Arms"], ["legs", "Legs"], ["torso", "Torso"]]) {   // injuries: one card line per wounded zone (card only — no map mark)
      const w = a?.injuries?.[zone];
      if (!w || !w.g) continue;
      const bleed = w.s ? 0 : (w.g === 2 ? 2 : 1);
      const effect = zone === "head" ? (w.g === 2 ? "no reactions" : "Observe and Investigate +10 AP") : zone === "arms" ? (w.g === 2 ? "no Strike or Grapple" : "strikes −20%, holds −20%") : zone === "torso" ? (w.g === 2 ? "maximum LF −25%" : "maximum LF −10%") : (w.g === 2 ? "cannot move; a dodge is 1 tile and costs double" : "−1 move and −1 dodge tile") + " (fliers ignore it)";
      out.push({ key: `wound-${zone}`, name: `${label}: ${w.g === 2 ? "maimed" : "wounded"}`, text: null, color: null, icon: null, count: null,
        detail: bleed ? `bleed ${bleed}` : "steady", help: `${effect}. MEND downgrades, TEND steadies the bleeding.` });
    }
    const lamps = (globalThis.ConceptCombatGladiatrix || (typeof module === "object" && module.exports ? (() => { try { return require("./classes/gladiatrix.js"); } catch { return null; } })() : null))?.lamps(a);   // the Gladiatrix GL1
    if (a?.radio && !a.defeated) out.push({ key: "radio", kind: "ready", name: "Calling a lift", text: null, color: "#e9c46a", icon: null, count: a.radio.left, detail: a.radio.left > 0 ? a.radio.left === 1 ? "until his next turn" : `${a.radio.left} of his turns left` : "waiting to be freed",
      help: "His team lifts him out as his turn starts. Beat him, come to terms with him or maim his arms to stop it; he can't be lifted out while someone is holding him." });   // the Mech's pilot (engine/titan-slayer.js)
    if (a?.form?.worn && !a.defeated) out.push({ key: "colossus", name: a.form.name, text: null, color: "#a6d85c", icon: null, count: null,
      detail: `worn · ${["head", "arms", "legs", "torso"].filter((z) => a.injuries?.[z]?.g).map((z) => `${z} ${a.injuries[z].g === 2 ? "maimed" : "wounded"}`).join(", ") || "every part whole"}`,   // the Somatic Colossus (engine/colossus.js)
      help: "A body grown around this fighter, two tiles by two. Two of its four parts maimed break it, and cost 20 AP off the next turn; it also ends if they let it go, fall, or run out of room for it. Wounds land on it, one a round at most, and go when it goes; the fighter's own wait underneath. A blast that covers more of it hurts it more." });
    if (lamps && !a.defeated) out.push({ key: "suspense", name: "Suspense", text: null, color: "#e9c46a", icon: null, count: null,
      lamps: lamps.n ? Array.from({ length: lamps.cap }, (_, i) => ({ text: lamps.lit[i]?.[0] || "", color: lamps.lit[i] ? "#e9c46a" : "#6d6a63", name: lamps.lit[i] || "Unlit" })) : null,   // on the board: a gold disc with the trick's initial, or a grey one
      detail: `${lamps.n} of ${lamps.cap}${lamps.lit.length ? `: ${lamps.lit.join(", ")}` : ""}`,
      help: `The crowd never gasps at the same trick twice. ${lamps.n >= lamps.cap ? "The crowd can hold no more: only a cut lets it breathe out." : `Still to count: ${lamps.left.join(", ")}.`} Measured Cut needs 2 and spends it all.` });
    // Ingredient totems (spec claude-ingredient-totems-spec): the host's card and hover name the totem, its buff and the turns left.
    const T = globalThis.ConceptCombatCommunion?.ingredients?.totems || (typeof module === "object" && module.exports ? (() => { try { return require("./terrain/communion.js").ingredients.totems; } catch { return null; } })() : null);
    if (a?.totem && !a.defeated) out.push({ key: "totem", name: a.totem.name, text: null, color: null, icon: null, count: a.totem.turnsLeft,
      detail: `${a.totem.turnsLeft} of the host's turns left`, help: `${T?.[a.totem.kind]?.text || "A woken ingredient buffs allies within 2."} It stands beside its host; it cannot attack or be attacked.` });
    const stones = (globalThis.ConceptCombatDuckGoliath || (typeof module === "object" && module.exports ? (() => { try { return require("./classes/duck-goliath.js"); } catch { return null; } })() : null))?.count(a);   // Duck Goliath HG2
    if (stones && !a.defeated) out.push({ key: "runes", kind: "ready", name: "Runes", text: `${stones.lit}/${stones.cap}`, color: stones.lit ? "#7fc4ff" : "#8a93a0", icon: null, count: null, detail: `${stones.lit} of ${stones.cap} lit`,
      help: "Every 2 tiles he gains on you in a turn lights one, up to 2 a turn, and one more lights if he starts his turn with hold of someone. A shove that moves him puts out 2; two of you beside him as his turn starts, 1." });
    if (!a?.defeated && a?.inventory?.includes("runestone")) out.push({ key: "runestone", kind: "ready", name: "Runestone", text: "◆", color: "#7fc4ff", icon: null, count: null, detail: "Unbroken", help: "The first hit that would do more than 10 damage does none, and the stone breaks. Smaller hits land as usual and don't break it." });   // R-20261224-14
    const torn = a?.defeated ? 0 : a?.states?.contradiction?.count || 0, most = state?.rules?.paradox?.stackCap ?? 3;   // Formal Rabbit FR3: one pip a stack
    if (torn) out.push({ key: "contradiction", kind: "harm", name: "Contradiction", text: null, color: null, icon: null, count: null, detail: `${"●".repeat(torn)}${"○".repeat(Math.max(0, most - torn))} ${torn} of ${most}`,
      help: "At the end of this fighter's turn, each one costs 2 ΦF. With less than 2 ΦF, it ends one of their own benefits instead. One they can't pay for stays." });
    for (const row of out) row.kind ||= kindOf(row);
    return out;
  }
  function marks(a, { showParry = false, wardAsNumber = false, actors = null, state = null } = {}) {   // actors: lets a held creature show its "Held" mark; state: where the fighter stands
    return rows(a, { showParry, actors, state }).filter(r => r.text || r.lamps || (wardAsNumber && r.key === "ward")).flatMap(r => {
      if (r.lamps) return r.lamps;
      if (r.key === "ward") return { text: String(a.status.ward.protection), color: "#e9c46a", name: r.name };
      return { text: r.key === "poison" && r.count != null ? `☠${r.count}` : r.text, color: r.color,
        ...(r.icon ? { icon: r.icon } : {}), ...(r.count != null ? { count: r.count } : {}), ...(r.pip ? { pip: true } : {}), name: r.name };
    });
  }
  const escape = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  // What kind of thing a condition does to its carrier: one shape and one colour each, shown on the card beside the name, so the
  // kind reads without colour. Card rows only: the board keeps its few marks (marks() below), since a mark for every condition would crowd it.
  const KINDS = {
    harm: { glyph: "▼", color: "#f08c83", label: "Harms" },           // loses LF, is hit harder, or does less
    limit: { glyph: "⊘", color: "#f4a261", label: "Limits" },         // movement or actions taken away
    protect: { glyph: "◆", color: "#9ad1ff", label: "Protects" },     // less harm, or cannot be shoved
    strengthen: { glyph: "▲", color: "#a6d85c", label: "Strengthens" },   // more harm, reach or movement
    heal: { glyph: "✚", color: "#7cd9b4", label: "Heals" },
    ready: { glyph: "◈", color: "#e9c46a", label: "Ready" },          // waiting for its moment
    pact: { glyph: "§", color: "#c9b3e8", label: "Agreement" },       // terms someone is held to
  };
  const KIND_KEYS = {
    harm: "poison burning infected seedLodge inebriated tippingPoint bleed drowning exposed quarry dread marked soaked woozy disheartened outlaw contempt hospitalityRejected entranced christmasDebt",
    limit: "stun titanSlow wrapped soothed asleep entangled rooted stagger silenced choked nigariSlow reagentSlow sampleTray slowStart slimed grounded held hyphalNet lockMove grappled constrained prone foldedAway afraid trapped detained crownEntranced petrified commandment friction",
    protect: "guard stance ward membrane takeRoot sharedBurden lawsProtection rememberedThreats immovable anchor tauntProtection guestRight malnote cushion domeHarmonic establishedGuard inputFilter intercept maidProtected",
    strengthen: "scramble moveAdd rangeBuff routeBudget catharsis attention cornerAdvice stillStance bloodyHands cyphPocket imaginedRehearsal onePossession order whatIf blur totem colossus",
    heal: "recovery hands fullChord hymn heldTones",
    ready: "propagule parry counterHold hometown ambush overwatch warpRun fulcrum verse playing chant suspense",
    pact: "standDown truce oath tenant",
  };
  const KIND_OF = Object.fromEntries(Object.entries(KIND_KEYS).flatMap(([kind, keys]) => keys.split(" ").map((key) => [key, kind])));
  const kindOf = (row) => (String(row.key).startsWith("wound-") ? "harm" : KIND_OF[row.key]) || null;
  function html(list, esc = escape, unit = "") {
    if (!list?.length) return "";
    return `<div class="cc-status-list" data-status-unit="${esc(unit)}" aria-label="Conditions">${list.map(r => `<details class="cc-status" data-status="${esc(r.key)}"><summary>${r.icon ? `<img src="combat/sprites/fx/status/${esc(r.icon)}.png" alt="" aria-hidden="true" onerror="this.hidden=true">` : KINDS[r.kind] ? `<b class="cc-status-kind" style="color:${KINDS[r.kind].color}" title="${KINDS[r.kind].label}" aria-hidden="true">${KINDS[r.kind].glyph}</b>` : ""}<span class="cc-status-name">${esc(r.name)}</span>${r.detail ? `<small>${esc(r.detail)}</small>` : ""}</summary><div class="cc-status-help">${KINDS[r.kind] ? `<b style="color:${KINDS[r.kind].color}">${KINDS[r.kind].glyph} ${KINDS[r.kind].label}.</b> ` : ""}${esc(r.help || "An active condition. No further duration or effect is recorded here.")}</div></details>`).join("")}</div>`;
  }
  // Redraws during effect waits must not close the explanation or steal its keyboard focus.
  function replace(panel, markup) {
    const key = d => `${d.closest("[data-status-unit]")?.dataset.statusUnit || ""}:${d.dataset.status}`;
    const old = [...(panel.querySelectorAll?.(".cc-status") || [])], opened = new Set(old.filter(d => d.open).map(key));
    const active = panel.ownerDocument?.activeElement;
    const focused = active?.matches(".cc-status > summary") && panel.contains(active) ? key(active.parentElement) : null;
    panel.innerHTML = markup;
    for (const d of panel.querySelectorAll?.(".cc-status") || []) {
      if (opened.has(key(d))) d.open = true;
      if (focused === key(d)) d.querySelector("summary").focus({ preventScroll: true });
    }
  }
  const artUses = () => Object.values(DEFINITIONS).filter(r => r.icon).map(r => ({ icon: r.icon, name: r.name }));
  return { rows, marks, html, replace, artUses, KINDS };
});
