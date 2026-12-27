"use strict";
// Sumo as Rock Paper Scissors, TR1 (Mala, R-20261226-16; claude-sumo-triangle-spec): a bout is a run of hidden picks.
// Charge beats Grip, Grip beats Sidestep, Sidestep beats Charge. The loser of a pick gives one clay tile and the winner
// steps up beside them; lose a pick with no clay behind you and you are out. Nothing else puts anyone out.
//
//   canOpen(s)                         → true when the two fighters stand on one line of clay and the row asked for picks
//   open(s)                            → s.phase = "bout" and s.sumoBout (engine.js create, after the first turn starts)
//   pick(s, move, H)                   → an error text, or null once both picks are shown and settled (engine/actions.js)
//   view(s)                            → what the player may know; the window and the computer in the player's seat read only this
//   seatPick(view, seed)               → the computer's pick when it sits in the player's seat (engine/ai.js)
//   rivalPick({ seed, n, habit, opens, history }) → the rival's pick. It is never handed the player's current pick.
//
// The rival's coming pick is worked out here and nowhere stored. s.sumoBout.habit is plain state, so nothing that faces the
// player may read it before it is named: view() is the one door. The window is modes/sumo-window.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatSumoPicks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RULES = { cap: 15, nameAfter: 2, fighterEdge: "dohyoEdge" };   // picks in a bout; showings before a habit is named; the technique that holds its owner in once
  const BEATS = { charge: "grip", grip: "sidestep", sidestep: "charge" };
  const MOVES = Object.keys(BEATS);
  const NAMES = { charge: "Charge", grip: "Grip", sidestep: "Sidestep" };
  const beaterOf = (move) => MOVES.find((m) => BEATS[m] === move);
  const beats = (a, b) => (a === b ? 0 : BEATS[a] === b ? 1 : -1);

  // fits(last): the moves the habit leans to after the last shown pick, or null when it does not apply. `won` is the player's side of it.
  const HABITS = {
    repeatsWins: { rate: 0.7, text: "When they win a pick, they like to try it again.", fits: (last) => (last?.won === -1 ? [last.them] : null) },
    answersLosses: { rate: 0.7, text: "When they lose a pick, they like to switch to what would have beaten you.", fits: (last) => (last?.won === 1 ? [beaterOf(last.you)] : null) },
    neverTwice: { rate: 0.5, text: "They seldom make the same move twice running.", fits: (last) => (last ? MOVES.filter((m) => m !== last.them) : null) },
  };
  const RIVALS = { oni_yokozuna: { habits: ["repeatsWins", "answersLosses", "neverTwice"], opens: { move: "charge", rate: 0.7 } } };
  const PLAIN = { habits: ["repeatsWins"], opens: null };   // a sumo rival with no row of their own
  const rivalOf = (character) => RIVALS[character] || PLAIN;

  function roll(seed, tag) {
    let h = 2166136261 ^ (seed >>> 0);
    for (const c of String(tag)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const oneOf = (list, r) => list[Math.floor(r * list.length)];
  const habitFor = (seed, character) => oneOf(rivalOf(character).habits, roll(seed, "sumo:habit"));

  function rivalPick({ seed, n, habit, opens = null, history = [] }) {
    const lean = history.length ? HABITS[habit].fits(history[history.length - 1]) : opens && [opens.move];
    const rate = history.length ? HABITS[habit].rate : opens?.rate;
    if (lean && roll(seed, `sumo:follow:${n}`) < rate) return oneOf(lean, roll(seed, `sumo:lean:${n}`));
    return oneOf(MOVES, roll(seed, `sumo:rival:${n}`));
  }

  // The line of clay. `back` points away from the other wrestler; behind() counts the clay tiles straight behind someone.
  const clayAt = (s, x, y) => s.modeSetup.dohyo.includes(`${x},${y}`);
  const back = (u, from) => [Math.sign(u.x - from.x), Math.sign(u.y - from.y)];
  function behind(s, u, from) {
    const [dx, dy] = back(u, from); let n = 0;
    while (clayAt(s, u.x + dx * (n + 1), u.y + dy * (n + 1))) n++;
    return n;
  }
  const nameOf = (u) => u.name || u.id;
  const pair = (s) => [s.actors[s.sumoBout.player], s.actors[s.sumoBout.foe]];
  // Dohyō Edge holds its owner in the first time they would go out, once a bout.
  const canHold = (s, u) => !s.sumoBout.held.includes(u.id) && !!u.learned?.includes(RULES.fighterEdge);

  function canOpen(s) {
    const setup = s.modeSetup;
    if (setup?.mode !== "sumo" || !setup.picks || s.outcome || s.phase !== "action" || s.film || s.trial || s.answerOffer) return false;
    // Counted standing or not: a third fighter who began off the clay is already out by now, and a latecomer reads as defeated until they arrive.
    const all = Object.values(s.actors), corners = all.filter((u) => u.side === "player" || u.side === "enemy");
    const you = s.actors.player, foe = corners.find((u) => u.side === "enemy");
    if (corners.length !== 2 || !foe || you?.side !== "player" || you.defeated || foe.defeated) return false;
    if (!clayAt(s, you.x, you.y) || !clayAt(s, foe.x, foe.y) || (you.x === foe.x) === (you.y === foe.y)) return false;
    const [dx, dy] = back(foe, you);   // unbroken clay between them, so whoever wins a pick lands on clay
    for (let x = you.x + dx, y = you.y + dy; x !== foe.x || y !== foe.y; x += dx, y += dy) if (!clayAt(s, x, y)) return false;
    return !all.some((u) => u !== you && u !== foe && !u.defeated && clayAt(s, u.x, u.y));   // a bystander on the clay: today's rules
  }

  // Wild things come in three shapes: a unit (x, y), a front (at), a spreading field (tiles). None may stand on the clay.
  function clearWild(s) {
    s.wild = (s.wild || []).filter((m) => {
      if (m.tiles) { for (const k of Object.keys(m.tiles)) if (s.modeSetup.dohyo.includes(k)) delete m.tiles[k]; return Object.keys(m.tiles).length > 0; }
      const at = Number.isInteger(m.x) ? [m.x, m.y] : m.at;
      return !Array.isArray(at) || !clayAt(s, at[0], at[1]);
    });
  }

  function open(s) {
    const foe = Object.values(s.actors).find((u) => u.side === "enemy");
    clearWild(s);
    s.sumoBout = { player: "player", foe: foe.id, habit: habitFor(s.seed, foe.character), shown: 0, named: false, held: [], history: [], said: [] };
    s.phase = "bout";
  }

  // engine/actions.js has already checked the phase and who is picking.
  function pick(s, move, H) {
    if (!Object.hasOwn(BEATS, move)) return "Pick Charge, Grip or Sidestep.";
    const b = s.sumoBout, [you, foe] = pair(s), last = b.history[b.history.length - 1];
    const them = rivalPick({ seed: s.seed, n: b.history.length + 1, habit: b.habit, opens: rivalOf(foe.character).opens, history: b.history });
    const won = beats(move, them);
    if (HABITS[b.habit].fits(last)?.includes(them)) b.shown++;
    b.history.push({ you: move, them, won }); b.said = [];
    const say = (row) => { b.said.push(row.text); H.log(s, row); };   // what the window reads out for this pick
    const winner = won > 0 ? you : foe, loser = won > 0 ? foe : you, edge = !!won && behind(s, loser, winner) === 0, saved = edge && canHold(s, loser);
    say({ kind: "bout", actor: won ? winner.id : you.id, target: won ? loser.id : foe.id, tiles: [[you.x, you.y], [foe.x, foe.y]],
      text: !won ? `You both picked ${NAMES[move]}. Nobody moves.`
        : `${NAMES[won > 0 ? move : them]} beats ${NAMES[won > 0 ? them : move]}.${edge ? "" : won > 0 ? ` ${nameOf(foe)} gives ground.` : " You give ground."}` });   // at the edge the next line says what happens
    if (saved) {
      b.held.push(loser.id);
      say({ kind: "bout", actor: loser.id, tiles: [[loser.x, loser.y]], text: `Dohyō Edge: ${nameOf(loser)} digs in at the straw and stays in.` });
    } else if (edge) {
      say({ kind: "ringOut", actor: winner.id, target: loser.id, tiles: [[loser.x, loser.y]], text: H.markRingOut(loser, winner.id, true) });
      return null;
    } else if (won) {
      const [dx, dy] = back(loser, winner);
      [winner.x, winner.y] = [loser.x, loser.y]; loser.x += dx; loser.y += dy;
    }
    if (!b.named && b.shown >= RULES.nameAfter) { b.named = true; H.log(s, { kind: "bout", actor: foe.id, text: HABITS[b.habit].text }); }
    if (b.history.length >= RULES.cap) s.modeSetup.verdict = judge(s, you, foe);
    return null;
  }

  // Nobody is out at the last pick: more clay behind you wins. Every winning pick moves the pair, so level clay means nobody led.
  function judge(s, you, foe) {
    const lead = behind(s, you, foe) - behind(s, foe, you);
    if (!lead) return { winner: "none", nonLethal: true, reason: s.sumoBout.history.some((h) => h.won) ? "The clay behind them is even. Nobody takes the bout." : "Fifteen picks and nobody gave ground. Nobody takes the bout." };
    const champ = lead > 0 ? you : foe;
    return { winner: champ.side, nonLethal: true, reason: `The judges give the bout to ${nameOf(champ)}: more clay behind them.` };
  }

  function view(s) {
    const b = s.sumoBout; if (!b) return null;
    const [you, foe] = pair(s), side = (u, from) => ({ id: u.id, at: [u.x, u.y], behind: behind(s, u, from), holds: canHold(s, u) });
    return { pick: Math.min(b.history.length + 1, RULES.cap), cap: RULES.cap, history: b.history.map((h) => ({ ...h })), said: [...b.said],
      you: side(you, foe), them: side(foe, you), habit: b.named ? { id: b.habit, text: HABITS[b.habit].text } : null };
  }

  // Guess until the habit is named, then answer it. A lean of two moves is met by the one that beats one and ties the other.
  function seatPick(v, seed) {
    const lean = v.habit && HABITS[v.habit.id].fits(v.history[v.history.length - 1]);
    if (!lean) return oneOf(MOVES, roll(seed, `sumo:seat:${v.pick}`));
    return lean.length === 1 ? beaterOf(lean[0]) : lean.find((m) => lean.every((o) => beats(m, o) >= 0));
  }

  return { RULES, BEATS, NAMES, HABITS, RIVALS, rivalOf, rivalPick, canOpen, open, pick, view, seatPick };
});
