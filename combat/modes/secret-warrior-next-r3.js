(function (root, factory) {
  const rules = factory();
  if (typeof module === "object" && module.exports) module.exports = rules;
  else root.ConceptCombatEncounterRuntime = rules;
})(globalThis, function () {
  "use strict";

  function create() {
    return { revision: 0, pending: [] };
  }

  function schedule(state, id, amount, dueRound) {
    if (state.pending.some(entry => entry.id === id)) return false;
    state.pending.push({ id, amount, dueRound, warning: null });
    return true;
  }

  function publish(state, id, side, earliestRound) {
    const entry = state.pending.find(item => item.id === id);
    if (!entry) return false;
    entry.dueRound = Math.max(entry.dueRound, earliestRound);
    entry.warning = { side, revision: ++state.revision, answered: false };
    return true;
  }

  // Stamp the notices the input window could answer. A later publication has a new revision.
  function openInput(state, side, canAnswer = () => true) {
    return state.pending
      .filter(entry => entry.warning?.side === side && !entry.warning.answered && canAnswer(entry.id))
      .map(entry => entry.warning.revision);
  }

  function closeInput(state, input) {
    if (!input?.length) return;
    for (const { warning } of state.pending) {
      if (warning && input.includes(warning.revision)) warning.answered = true;
    }
  }

  function status(state, id) {
    const entry = state.pending.find(item => item.id === id);
    if (!entry) return null;
    return {
      amount: entry.amount,
      dueRound: entry.dueRound,
      awaitingResponse: entry.warning !== null && !entry.warning.answered
    };
  }

  function discard(state, id) {
    state.pending = state.pending.filter(entry => entry.id !== id);
  }

  function downbeat(state, round, { terminal = false } = {}) {
    const result = { ready: [], deferred: [] };
    if (terminal) {
      state.pending = [];
      return result;
    }

    const remaining = [];
    for (const entry of state.pending) {
      if (entry.dueRound > round) {
        remaining.push(entry);
      } else if (entry.warning && !entry.warning.answered) {
        entry.dueRound = round + 1;
        remaining.push(entry);
        result.deferred.push(entry.id);
      } else {
        result.ready.push({ id: entry.id, amount: entry.amount });
      }
    }
    state.pending = remaining;
    return result;
  }

  // Definitions live here, not in content.js: this file is left out of the public build. They are hidden from enumeration, so lookups by id work
  // and no list, registry or library shows them. The engine calls install once, when it is made.
  const KIT = {
    encounterSet: { name: "Set the Staff", tier: "basic", concepts: ["solfeggio"], cost: 4, tempoCost: 25 },
    encounterMove: { name: "Transpose", tier: "refined", concepts: ["cipher"], cost: 5, tempoCost: 35 },
    encounterAnswer: { name: "Counterpoint", tier: "refined", concepts: ["solfeggio", "cipher"], cost: 6, tempoCost: 35 },
    encounterFinal: { name: "Final Chord", tier: "ultimate", concepts: ["solfeggio"], cost: 16, tempoCost: 50, announce: "Everyone sing the last bar." },
  };
  const NOTE_CAP = 12, KEY_CHANGE = 4;
  const ENCOUNTER = "secretWarriorRound3", ARENA = "warfareField", BOSS = "sealedr3", OWNER = `boss-${BOSS}`, LABEL = "Secret Warrior";
  const note = "A sealed fight. The agents will not describe it here.";
  const ROW = { name: LABEL, kind: BOSS, sealed: true, omega: false, noEnrage: true, size: { w: 1, h: 1 }, lf: 520, concepts: ["solfeggio", "cipher"],
    look: "Sealed until the fight.", teaches: "Read the marked ground.", abilities: {}, enragedUnlocks: {}, orb: null };
  // The first win pays this card, once. It stays out of D.cards, so no list, shop, drop, foe's deck or almanac shows it; a lookup by id finds it.
  const PRIZE = { id: "sealedr3Card", name: "The Downbeat", kind: "set", rarity: "legendary", cost: 7, copies: 1, condition: { id: "roundAtLeast", n: 3, tier: "soft" },
    target: "none", range: 3, line: true, open: true, trigger: ["onTurnStart"], effects: [{ key: "damage", potency: 35, type: "rubedo" }, { key: "push", tiles: 1 }], contacts: [], goal: "pressure",
    art: { key: "sealedr3-card", size: "card", src: "../sprites/sealedr3/card.png", w: 300, h: 450, baked: true }, flavor: "Four lines on the ground, and the beat already chosen.", series: "Sealed Fights", status: "live" };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const TRAITS = ["honest", "stubborn", "traditionalist"];
  const LIVE_SOURCES = 2, REACH = 5, SOURCE_LF = 12, PAYMENT = 30, MOST = 59, WILL = 100, GRACE = 24;
  // MOST: what one staff may ever ask, however long it waits. GRACE: his own glamour, the most anyone can show him (concept 1, clothes 20, shine 3); the presence rule subtracts it.
  // What Observe finds. He is honest, so the tell is open from the start and the first look finds the rest.
  const PROFILE = { traits: TRAITS, obs: [
    { kind: "tell", id: "written", text: "He never strikes on the turn he writes. A staff pays at the start of a later round, and the ground shows which.", difficulty: 1 },
    { kind: "realization", id: "answers", text: "A staff pays the first unit counted from its fork. Leave the tiles, stand an ally nearer the fork, or break the fork.", difficulty: 1 },
    { kind: "realization", id: "fermata", text: `Fermata: the first field blow of each round does nothing to him. He holds it and adds up to ${NOTE_CAP} LF to his oldest staff. Break that fork and the note is lost.`, difficulty: 1 },
    { kind: "realization", id: "modulation", text: `Modulation: once a round, when one of your side enters a form or opens a Dream Space in his sight, he moves a staff over them. With no staff he gains up to ${KEY_CHANGE} ΦF.`, difficulty: 1 },
    { kind: "realization", id: "will", text: `His will is ${WILL}, where a common foe's is 10. Presence can break it, over many turns, and he keeps writing while you try. Finery does not impress him; dread does.`, difficulty: 1 },
  ] };

  function hidden(table, id, value) {
    if (table && !Object.prototype.hasOwnProperty.call(table, id)) Object.defineProperty(table, id, { value, enumerable: false, configurable: true, writable: true });
  }
  const cardsData = () => (typeof module === "object" && module.exports ? require("../cards/cards-data.js") : globalThis.ConceptCombatCardsData);
  const insightData = () => (typeof module === "object" && module.exports ? require("../insight/insight-data.js") : globalThis.ConceptCombatInsightData);
  let host = null;   // the engine's map readers, kept for the board and the text: they are asked with a state only
  function install(C, bosses, H) {
    host = H || host;
    const cards = cardsData();
    if (cards) { hidden(cards, "sealed", {}); hidden(cards.sealed, PRIZE.id, PRIZE); }
    hidden(bosses?.bosses, BOSS, ROW);
    hidden(insightData()?.profiles, OWNER, PROFILE);
    hidden(C.characters, OWNER, { name: LABEL, side: "enemy", primary: ROW.concepts[0], secondary: ROW.concepts[1], reserve: [], level: 1, ultimateCharge: 0,
      sprite: BOSS, ai: "boss", color: "#c9a0dc", bossAbilityIds: Object.keys(KIT) });
    for (const [id, row] of Object.entries(KIT)) hidden(C.abilities, id, { ...row, delivery: "field", target: "tile", effect: "encounter",
      area: { shape: "single" }, range: REACH, potency: 0, damageType: "rubedo", mechanism: "Written across the ground; it pays on the downbeat." });
  }

  function battleOptions({ seed = 0 } = {}) {
    return {
      encounter: ENCOUNTER, mode: "classic", seed: seed >>> 0, startingActor: "player", title: LABEL, encounterRuntime: { ownerId: OWNER },
      participants: [
        { id: "player", character: "warden", side: "player", at: [1, 4] },
        { id: OWNER, character: OWNER, boss: BOSS, name: LABEL, side: "enemy", at: [11, 3], size: { ...ROW.size }, maxLF: ROW.lf, startingLF: ROW.lf, maxPF: 40,
          traits: TRAITS.slice(), fixedIdentity: true },   // fixed: nothing is rolled, so what Observe shows, his passives and his traits are one thing
      ],
    };
  }
  const won = state => state?.encounter === ENCOUNTER && state.outcome?.winner === "player";   // however she won: felled, submitted or stood down
  // Paid on the first win and marked as given, so a replay, a reload or a sold copy never brings another.
  function award(account, book) {
    const given = account?.cardbook?.giftedIds?.[PRIZE.id];
    if (!book || given) return null;
    const next = book.grant(account, PRIZE.id, 1);
    return { account: { ...next, cardbook: { ...next.cardbook, giftedIds: { ...next.cardbook.giftedIds, [PRIZE.id]: true } } }, lines: [`Kept: ${PRIZE.name}, a legendary card. Put it in your Battle deck.`] };
  }
  function ending(state) {
    if (state?.outcome?.winner === "player") return "The last bar is never sung. The ground is only ground again.";
    if (state?.outcome?.winner === "enemy") return "The measure closes on the beat it promised.";
    return "The measure runs out before the piece does.";
  }

  const transfer = {
    id: "tr-sealed-r3",
    question: "A staff is about to pay, and two units of your side stand on its tiles. What happens?",
    choices: [
      { id: "a", text: "Only the unit nearer the fork pays.", correct: true, feedback: "Yes. The staff is counted from the fork, and it pays the first unit it meets. A friend standing nearer takes it for you." },
      { id: "b", text: "Both units pay, because both stand on marked ground.", correct: false, feedback: "A staff pays once, to the first unit counted from the fork. The unit behind is covered." },
      { id: "c", text: "Breaking the fork now only makes the payment later.", correct: false, feedback: "Breaking the fork ends that staff. Nothing on it is paid, a held note included." },
    ],
    rubric: { correctness: "Names the first unit counted from the fork", boundary: "Does not claim that every marked tile pays" },
  };

  function init(s, { ownerId }, H) {
    const owner = s.actors[ownerId];
    if (!owner) return;
    s.encounterRuntime = { ownerId, schedule: create(), input: null, nextSource: 0 };
    H?.Parley?.SECRET_ENCOUNTERS?.add(ENCOUNTER);   // secret fights leave the meal share out of talk odds (R-20261125-11)
    if (owner.boss === BOSS) Object.assign(owner, { traits: TRAITS.slice(), willpower: WILL, maxWillpower: WILL, passives: { ...owner.passives, glamourAdd: GRACE } });   // no rolled extras: the three are the design
    if (H?.Parley && s.actors.player) { H.Parley.lock(s, "player", ownerId); for (const pair of Object.keys(s.parley.locked)) s.parley.locked[pair] ||= 1; }   // the lock reads its round as true or false, and this is round 0. Nobody talks him out of the fight: a hired truce may pause him, terms may not end it
    if (!owner.boss) owner.learned = [...new Set([...(owner.learned || []), ...Object.keys(KIT)])];
  }

  const ownSources = (s, owner) => s.arena.objects.filter(o => o.encounterOwner === owner.id && o.hp > 0);

  // The staff a new one replaces: with every slot taken, the oldest that no opponent stands on. A staff somebody stands on is never taken back.
  function spent(s, owner, H) {
    const own = ownSources(s, owner);
    return own.length < LIVE_SOURCES ? null : own.find(o => !rivals(s, owner).some(u => covered(u, o, H))) || null;
  }

  // Aiming: the ordinary technique path has already run its gates and runs its prices after this. Nothing here changes state.
  function aim(s, actor, m, action, H) {
    const fail = error => ({ ok: false, error });
    const fight = s.encounterRuntime;
    if (!fight || actor.id !== fight.ownerId) return fail("That technique is not available to this unit.");
    const live = key => { const row = actor.status?.[key]; return row && (row.until == null || row.until >= actor.ownerTurns); };
    if (live("detained")) return fail("A detained unit cannot use techniques.");   // the ordinary path checks these two only outside a preview
    if (live("petrified")) return fail("Petrified: stone cannot act.");
    if (m.ability === "encounterFinal") {
      const own = ownSources(s, actor);
      if (!own.length) return fail("There is no staff to sound.");
      if (!action.announce) return fail("The last chord must be announced.");
      return { ok: true, tiles: own.flatMap(o => o.sealedTiles.map(p => [...p])), targets: [] };
    }
    const step = laneStep(action.tiles);
    if (!step || action.tiles.length !== 3 || action.tiles.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isInteger))) return fail("Choose three tiles in a straight line.");
    const tiles = action.tiles.map(p => [...p]);
    if (tiles.some(([x, y]) => !H.inside(s, x, y) || H.dist(s, actor.x, actor.y, x, y) > REACH)) return fail("The selected tiles are out of reach.");
    if (tiles.some(([x, y]) => H.dreamCanReach && !H.dreamCanReach(s, actor, m, x, y))) return fail("The sealed Dream Space blocks this technique.");
    const old = m.ability === "encounterMove" ? null : spent(s, actor, H);
    const own = ownSources(s, actor).filter(o => o !== old), moving = m.ability === "encounterMove" ? own.find(o => o.id === action.lane) : null;
    if (m.ability === "encounterMove") {
      if (!moving) return fail("Choose a live staff to move.");
      if (moving.shifted) return fail("That staff has already moved once.");
      const dx = tiles[0][0] - moving.sealedTiles[0][0], dy = tiles[0][1] - moving.sealedTiles[0][1];
      if (Math.abs(dx) + Math.abs(dy) !== 1 || !tiles.every(([x, y], i) => x === moving.sealedTiles[i][0] + dx && y === moving.sealedTiles[i][1] + dy)) return fail("A staff moves one whole tile.");
    } else if (own.length >= LIVE_SOURCES) return fail("Two sources are already active.");
    if (!openGround(s, ...tiles[0], H)) return fail("The source needs an open tile.");
    const all = rivals(s, actor), lead = leadOf(all), on = (unit, list) => list.some(([x, y]) => H.coversTile(unit, x, y));
    if (lead && on(lead, tiles) && own.some(o => o !== moving && on(lead, o.sealedTiles))) return fail(`One staff already threatens ${lead.name}.`);
    if (m.ability === "encounterAnswer") {
      if (!own.length) return fail("There is no staff to answer.");
      if (!all.some(u => u !== lead && on(u, tiles))) return fail("The answer is written over an ally.");
    }
    return { ok: true, tiles, targets: [], lane: moving?.id || null };
  }

  // `mover` may be standing there: it will have left by the time the tile is used.
  function openGround(s, x, y, H, mover = null) {
    const unit = H.actorAt(s, x, y);
    return !((unit && unit !== mover) || H.barrierAt(s, x, y) || H.tileAt(s, x, y)?.blocksMove || s.arena.objects.some(o => o.hp > 0 && H.coversTile({ x: o.x, y: o.y, size: o.size }, x, y)));
  }

  // A tile nobody can stand on, its own fork aside: it pays nobody, so it is neither marked nor named.
  const solid = (s, x, y) => !!host && !!(host.barrierAt(s, x, y) || host.tileAt(s, x, y)?.blocksMove || s.arena.objects.some(o => o.hp > 0 && host.coversTile(o, x, y)));
  const standing = (s, source) => source.sealedTiles.map((p, i) => ({ at: [...p], n: i + 1 })).filter(({ at, n }) => n === 1 || !solid(s, ...at));

  function resolve(s, actor, inst, H) {
    const fight = s.encounterRuntime, tiles = inst.tiles.map(p => [...p]), [x, y] = tiles[0];
    if (inst.ability === "encounterFinal") {   // louder, never sooner: each staff still pays on its own downbeat, and falls with it
      for (const source of ownSources(s, actor)) {
        const entry = fight.schedule.pending.find(e => e.id === source.id);
        if (!entry) continue;
        entry.amount = Math.min(MOST, Math.round(entry.amount * (inst.mult || 1)));
        H.log(s, { kind: "act", actor: actor.id, tiles: source.sealedTiles.map(p => [...p]), text: describeSource(s, source.id) });
      }
      return;
    }
    if (inst.ability === "encounterMove") {
      const source = ownSources(s, actor).find(o => o.id === inst.lane);
      Object.assign(source, { x, y, sealedTiles: tiles, shifted: true });
      return announce(s, actor, source.id, H);
    }
    const old = spent(s, actor, H);
    if (old) {
      s.arena.objects = s.arena.objects.filter(o => o !== old);   // its payment goes with it: sync drops what has no live staff
      H.log(s, { kind: "effect", actor: actor.id, tiles: [[old.x, old.y]], text: `Nobody stands on the staff at (${old.x},${old.y}). ${actor.name} lets it go.` });
    }
    const first = inst.ability === "encounterAnswer" ? ownSources(s, actor)[0] : null;
    const id = `encounter-source-${++fight.nextSource}`;
    s.arena.objects.push({ id, kind: "object", type: "barrel", tags: ["structure"], encounterOwner: actor.id, x, y, hp: SOURCE_LF, maxHp: SOURCE_LF, sealedTiles: tiles });
    schedule(fight.schedule, id, PAYMENT, first ? Math.max(s.round + 1, status(fight.schedule, first.id)?.dueRound || 0) : s.round + 1);
    announce(s, actor, id, H);
  }

  // Every new or moved lane is a new public warning, and the log line is written from the record that pays.
  function announce(s, actor, id, H) {
    const side = Object.values(s.actors).find(unit => unit.side !== actor.side && !unit.defeated)?.side;
    if (side) publish(s.encounterRuntime.schedule, id, side, s.round + 1);
    H.log(s, { kind: "act", actor: actor.id, tiles: liveSource(s, id).sealedTiles.map(p => [...p]), text: describeSource(s, id) });
  }

  // The first field blow of each round does nothing to him and is written into his oldest live staff, to be paid with it. No staff, no note.
  function holdField(s, target, inst, potency, H) {
    const fight = s.encounterRuntime;
    if (target?.id !== fight.ownerId || inst?.delivery !== "field" || !(potency > 0) || fight.heldRound === s.round) return false;
    fight.heldRound = s.round;
    const source = ownSources(s, target)[0], entry = source && fight.schedule.pending.find(e => e.id === source.id);
    const note = Math.min(NOTE_CAP, Math.round(potency), entry ? MOST - entry.amount : NOTE_CAP);
    if (entry) entry.amount += note;
    H.log(s, { kind: "effect", actor: target.id, tiles: entry ? source.sealedTiles.map(p => [...p]) : [[target.x, target.y]], text: entry
      ? `${target.name} holds the note: +${note} on the staff at (${source.x},${source.y}). It pays ${entry.amount} LF on its downbeat.`
      : `${target.name} holds the note, and there is no staff to write it on.` });
    return true;
  }

  // Once a round, a seen opponent who enters a form or opens a Dream Space brings a live staff over their tile; with no staff he gains the price of one.
  // Read by comparing the state before and after a whole action, so every way into a form counts and none needs its own hook.
  function react(before, s, H) {
    const fight = s.encounterRuntime, owner = s.actors[fight.ownerId];
    if (!owner || owner.defeated || fight.keyRound === s.round) return;
    const formOf = u => u?.form ? u.form.formId || u.form.name || "form" : null;
    const changed = rivals(s, owner).filter(u => before.actors[u.id] && H.hasSight(s, owner.x, owner.y, u.x, u.y)
      && ((formOf(u) && formOf(u) !== formOf(before.actors[u.id])) || (s.dreamSpace?.owner === u.id && before.dreamSpace?.owner !== u.id)));
    const unit = leadOf(changed), own = ownSources(s, owner);
    if (!unit) return;
    if (!own.length) {
      fight.keyRound = s.round;
      const gain = Math.min(KEY_CHANGE, owner.maxPF - owner.pf);
      owner.pf += gain;
      H.log(s, { kind: "effect", actor: owner.id, target: unit.id, text: `${unit.name} changes key. ${owner.name} gains ${gain} ΦF.` });
      return;
    }
    if (own.some(o => covered(unit, o, H))) return;
    const lead = leadOf(rivals(s, owner));
    for (const source of own) for (const tiles of lanesOver(unit)) {
      if (tiles.some(([x, y]) => !H.inside(s, x, y) || H.dist(s, owner.x, owner.y, x, y) > REACH) || !openGround(s, ...tiles[0], H)) continue;
      if (lead && tiles.some(([x, y]) => H.coversTile(lead, x, y)) && own.some(o => o !== source && covered(lead, o, H))) continue;
      fight.keyRound = s.round;
      Object.assign(source, { x: tiles[0][0], y: tiles[0][1], sealedTiles: tiles });
      H.log(s, { kind: "effect", actor: owner.id, target: unit.id, text: `${unit.name} changes key, and a staff follows.` });
      return announce(s, owner, source.id, H);
    }
  }

  function describeSource(s, id) {
    const entry = status(s.encounterRuntime.schedule, id);
    if (!entry || !liveSource(s, id)) return null;
    const deadline = entry.awaitingResponse ? `round ${entry.dueRound} or later, after a response` : `round ${entry.dueRound}`;
    const source = liveSource(s, id);
    const tiles = standing(s, source).map(({ at: [x, y] }) => `(${x},${y})`).join(" → ");
    return `Staff: ${entry.amount} LF at the start of ${deadline}, to the first unit on ${tiles}, counted from the fork at (${source.x},${source.y}), which has ${source.hp} HP. Leave the tiles, stand an ally nearer the fork, or break the fork. Walls do not stop it.`;
  }

  // What the board shows, read from the record that pays, so the drawing cannot promise anything else.
  function lanesOf(s) {
    const fight = s?.encounterRuntime;
    if (!fight) return [];
    return fight.schedule.pending.flatMap(entry => {
      const source = liveSource(s, entry.id);
      if (!source) return [];
      const { amount, dueRound, awaitingResponse } = status(fight.schedule, entry.id);
      const open = standing(s, source);
      return [{ id: entry.id, tiles: open.map(t => t.at), counts: open.map(t => t.n), amount, dueRound, awaitingResponse, label: `${amount} LF · R${dueRound}${awaitingResponse ? "+" : ""}` }];
    });
  }

  // The frames, under everything that stands on the ground. Dashed while the warning waits for an answer.
  function drawLanes(s, { g, onGround, tw, th, threats = [] }) {
    for (const threat of threats) for (const [x, y] of threat.tiles) onGround(x, y, (px, py) => {   // a set card that marks its ground, in any battle
      g.save(); g.strokeStyle = "#ffd866"; g.lineWidth = 3; g.setLineDash([3, 5]); g.strokeRect(px + 8, py + 8, tw - 16, th - 16); g.restore();
    });
    lanesOf(s).forEach((lane, row) => lane.tiles.forEach(([x, y], i) => onGround(x, y, (px, py) => {
      const inset = 3 + row * 5;   // two lanes over one tile stay two frames
      g.save();
      g.fillStyle = "rgba(242,193,78,.30)"; g.fillRect(px + inset, py + inset, tw - inset * 2, th - inset * 2);
      g.strokeStyle = "#ffd866"; g.lineWidth = 4; g.setLineDash(lane.awaitingResponse ? [6, 4] : []);
      g.strokeRect(px + inset, py + inset, tw - inset * 2, th - inset * 2);
      g.restore();
    })));
  }

  // The writing, over the board's objects: the price and the round above the fork, then each tile's place in the count.
  function drawLaneLabels(s, { g, upright, centre, tw, th }) {
    lanesOf(s).forEach((lane, row) => lane.tiles.forEach(([x, y], i) => upright(x, y, () => {
      const [mid, cy] = centre(x, y), cx = i ? mid - tw * .38 : mid, text = i ? String(lane.counts[i]) : lane.label, size = Math.max(11, Math.round(tw * .17));
      const w = text.length * size * .62 + 8, h = size + 6, top = i ? cy - th * .46 + row * h : cy - th * 1.15 - h;
      g.save();
      g.fillStyle = "rgba(20,16,28,.88)"; g.fillRect(cx - w / 2, top, w, h);
      g.fillStyle = "#ffe9a8"; g.font = `700 ${size}px ui-monospace, Menlo`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(text, cx, top + h / 2);
      g.restore();
    }, { w: 1, up: 2.2 })));
  }

  function spriteOf(s, source) {
    const lane = lanesOf(s).find(entry => entry.id === source.id);
    const look = source.hp < source.maxHp ? "damaged" : lane && !lane.awaitingResponse && lane.dueRound <= s.round + 1 ? "active" : "intact";
    return `../${BOSS}/fork-${look}`;   // sealed art stays in the sealed folder
  }

  // The driver. It reads only what the table shows: where seen opponents stand, the live lanes, his own pools. It decides every ordinary turn, so the
  // generic chooser never spends his turn on a blow, a house or an idle cast.
  const rivals = (s, owner) => Object.values(s.actors).filter(u => u.side !== owner.side && !u.defeated && !u.notArrived);
  const leadOf = list => list.find(u => u.id === "player") || list[0] || null;

  function lanesOver(target) {
    const out = [];
    for (const [dx, dy] of DIRS) for (const at of [2, 1]) {   // the source stands two tiles off, or beside the target when that is the only room
      const tiles = [0, 1, 2].map(i => [target.x + (at - i) * dx, target.y + (at - i) * dy]);
      out.push(tiles);
    }
    return out;
  }

  function firstLegal(s, H, owner, ability, target) {
    for (const tiles of lanesOver(target)) {
      const action = { type: "ability", actor: owner.id, ability, tiles };
      if (H.preview(s, action).ok) return action;
    }
    return null;
  }

  function choose(s, H, isTarget) {
    const turn = H.decider(s), fight = s.encounterRuntime;
    if (turn?.kind !== "turn" || turn.actor !== fight.ownerId) return null;
    const owner = s.actors[fight.ownerId];
    if (!owner || owner.defeated) return null;
    const seen = rivals(s, owner).filter(u => isTarget(u) && H.hasSight(s, owner.x, owner.y, u.x, u.y));
    const lead = seen.includes(leadOf(rivals(s, owner))) ? leadOf(seen) : null, others = byHarm(s, owner, seen.filter(u => u !== lead));
    const own = ownSources(s, owner), threatened = lead && own.some(o => covered(lead, o, H));
    if (!own.length) for (const target of lead ? [lead, ...others] : others) {
      const action = firstLegal(s, H, owner, "encounterSet", target);
      if (action) return action;
    }
    if (threatened) {
      const chord = { type: "ability", actor: owner.id, ability: "encounterFinal", announce: true };
      if (H.preview(s, chord).ok) return chord;
    }
    if (own.length && lead && !threatened) {
      const action = slide(s, H, owner, own, lead) || firstLegal(s, H, owner, "encounterSet", lead);
      if (action) return action;
    }
    if (own.length) for (const target of others) if (!own.some(o => covered(target, o, H))) {
      const action = firstLegal(s, H, owner, "encounterAnswer", target);
      if (action) return action;
    }
    return reposition(s, H, owner, lead || leadOf(rivals(s, owner).filter(isTarget))) || { type: "end", actor: owner.id };
  }

  // Follow a target that stepped one tile aside, with the staff already on the ground.
  function slide(s, H, owner, own, target) {
    for (const source of own) for (const [dx, dy] of DIRS) {
      const tiles = source.sealedTiles.map(([x, y]) => [x + dx, y + dy]);
      if (!tiles.some(([x, y]) => H.coversTile(target, x, y))) continue;
      const action = { type: "ability", actor: owner.id, ability: "encounterMove", lane: source.id, tiles };
      if (H.preview(s, action).ok) return action;
    }
    return null;
  }

  // Harm already done to him, read from the public log; ties keep the table's order.
  function byHarm(s, owner, units) {
    const harm = id => s.log.reduce((sum, e) => sum + (e.kind === "damage" && e.target === owner.id && e.actor === id ? e.amount || 0 : 0), 0);
    return units.map(u => [u, harm(u.id)]).sort((p, q) => q[1] - p[1]).map(([u]) => u);
  }

  // Walk the real path to the nearest tile a lane on the target can be written from; with no such tile, take the step that ends closest. A step that
  // gains nothing is never taken, so a turn always ends.
  function reposition(s, H, owner, target) {
    if (!target) return null;
    const canWriteFrom = (x, y) => H.hasSight(s, x, y, target.x, target.y) && lanesOver(target).some(tiles =>
      tiles.every(([tx, ty]) => H.inside(s, tx, ty) && H.dist(s, x, y, tx, ty) <= REACH)
      && !(tiles[0][0] === x && tiles[0][1] === y) && openGround(s, ...tiles[0], H, owner));
    if (canWriteFrom(owner.x, owner.y)) return null;
    const options = H.moveOptions(s, owner.id);
    if (!options.length) return null;
    const walk = H.movePaths(s, owner, s.arena.w * s.arena.h * 4);
    const goal = [...walk.dist].filter(([, n]) => n > 0).map(([k, n]) => ({ at: k.split(",").map(Number), n }))
      .filter(g => canWriteFrom(...g.at)).sort((p, q) => p.n - q.n)[0];
    const path = goal ? walk.pathTo(...goal.at) : [];
    for (const [x, y] of [...path].reverse()) if (options.some(o => o.to[0] === x && o.to[1] === y)) return { type: "move", actor: owner.id, to: [x, y] };
    const far = ([x, y]) => H.dist(s, x, y, target.x, target.y);
    const closer = options.filter(o => far(o.to) < far([owner.x, owner.y])).sort((p, q) => far(p.to) - far(q.to) || p.tempoCost - q.tempoCost)[0];
    return closer ? { type: "move", actor: owner.id, to: closer.to } : null;
  }

  function covered(actor, source, H) {
    return source.sealedTiles.some(([x, y]) => H.coversTile(actor, x, y));
  }

  function laneStep(tiles) {
    if (!Array.isArray(tiles) || tiles.length < 2 || !tiles.every(Array.isArray)) return null;
    const [x0, y0] = tiles[0];
    const [x1, y1] = tiles[1];
    const dx = x1 - x0, dy = y1 - y0;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
    if (!tiles.every((p, i) => p[0] === x0 + i * dx && p[1] === y0 + i * dy)) return null;
    return [dx, dy];
  }

  function stepOpen(s, actor, x, y, H) {
    if (!H.inside(s, x, y)) return false;
    if (H.sized(actor) && !H.footOpen(s, actor, x, y, "move")) return false;
    if (H.heightAt(s, x, y) - H.heightAt(s, actor.x, actor.y) >= 2) return false;
    const other = H.actorAt(s, x, y);
    if (other && other.id !== actor.id) return false;
    if (H.barrierAt(s, x, y) || H.tileAt(s, x, y)?.blocksMove) return false;
    return !(s.arena.objects || []).some(o => o.hp > 0 && H.coversTile({ x: o.x, y: o.y, size: o.size }, x, y));
  }

  function shiftPaid(s, actor, source, H) {
    const step = laneStep(source.sealedTiles);
    if (!step || actor.defeated) return;
    const x = actor.x + step[0], y = actor.y + step[1];
    if (!stepOpen(s, actor, x, y, H)) return;
    // The shared push, carried to this exact tile: stances, anchors and roots hold as their text says; the tile is already known to be free, so nothing collides.
    H.knock(s, s.actors[s.encounterRuntime.ownerId], actor, 1, { name: "Downbeat", damageType: "rubedo", from: [actor.x, actor.y], to: [x, y] }, "pressure");
  }

  function liveSource(s, id) {
    return s.arena.objects.find(o => o.id === id && o.hp > 0 && o.sealedTiles);
  }

  // Whose turn answers a warning. While she stands, only a turn she is given to play: an ally that acts by itself cannot answer for her.
  const hers = u => u.id === "player" || u.soulOf === "player" || u.controller === "player";
  function answers(s, actor) {
    return hers(actor) || !Object.values(s.actors).some(u => hers(u) && u.side === actor.side && !u.defeated && !u.notArrived);
  }

  function inputReady(s, actor, isExtraBeat, H) {
    if (s.preview || s.outcome || s.phase !== "action" || s.film || isExtraBeat || !actor || actor.defeated || actor.tempo <= 0) return;
    const fight = s.encounterRuntime;
    if (!answers(s, actor)) return;
    const token = openInput(fight.schedule, actor.side);
    const input = fight.input;
    fight.input = input?.actorId === actor.id && input.ownerTurns === actor.ownerTurns
      ? { ...input, token: [...new Set([...input.token, ...token])] }
      : { actorId: actor.id, ownerTurns: actor.ownerTurns, token };
  }

  function inputFinished(s, actor) {
    const fight = s.encounterRuntime;
    const input = fight.input;
    if (!input || input.actorId !== actor?.id || input.ownerTurns !== actor.ownerTurns) return;
    closeInput(fight.schedule, input.token);
    fight.input = null;
  }

  function clear(s) {
    const fight = s.encounterRuntime;
    downbeat(fight.schedule, s.round, { terminal: true });
    fight.input = null;
  }

  function settle(s, H) {
    const fight = s.encounterRuntime;
    const owner = s.actors[fight.ownerId];
    const terminal = s.outcome || s.round > s.rules.maxRounds || !owner || owner.defeated;
    if (terminal) return clear(s);

    sync(s);
    const { ready, deferred } = downbeat(fight.schedule, s.round);
    for (const id of deferred) H.log(s, { kind: "effect", actor: owner.id, text: describeSource(s, id) });
    const paid = new Set();   // one payment a unit a beat, however it came to stand on two lanes
    for (const { id, amount } of ready) {
      const source = liveSource(s, id);
      if (!source) continue;
      const possible = Object.values(s.actors).filter(actor =>
        actor.side !== owner.side && !actor.defeated && !actor.notArrived
      );
      const first = source.sealedTiles.map(([x, y]) => possible.find(actor => H.coversTile(actor, x, y))).find(Boolean);
      if (first && paid.has(first.id)) H.log(s, { kind: "effect", actor: owner.id, target: first.id, text: `${first.name} has already paid this downbeat.` });
      const targets = first && !paid.has(first.id) ? [first] : [];
      for (const actor of targets) {
        paid.add(actor.id);
        H.hit(s, owner, actor, { name: "Downbeat", delivery: "field", damageType: "rubedo" },
          amount, [], { label: "Downbeat", revealField: true });
        if (!actor.defeated && !s.outcome) shiftPaid(s, actor, source, H);
        H.checkOutcome(s);
        if (s.outcome) return clear(s);
      }
      if (source.encounterOwner) s.arena.objects = s.arena.objects.filter(o => o.id !== id);
    }
  }

  function sync(s) {
    const schedule = s.encounterRuntime.schedule;
    schedule.pending = schedule.pending.filter(entry => liveSource(s, entry.id));
  }

  const Mode = { create, schedule, publish, openInput, closeInput, status, discard, downbeat,
    ENCOUNTER, ARENA, BOSS, label: LABEL, note, battleOptions, won, award, ending, transfer, PRIZE, PAYMENT,
    install, init, aim, resolve, holdField, react, describeSource, lanesOf, drawLanes, drawLaneLabels, spriteOf, choose, inputReady, inputFinished, settle, clear, sync };
  Mode.featuredEncounter = Mode;   // the home page and the mode screen offer this fight; ui.js reads it
  return Mode;
});
