"use strict";
// The Loci cartridge's battle rules (claude-loci-cartridge-spec 3.4): two sides face each other, one creature out at a time.
// Nothing here is the battle engine: no AP, no map, no luck. A move does its power times what the concept graph says.
//
//   chart(graph)              (attack, defend) -> 2 when the attack's concept opposes the defender's, 0.5 when the two compose, else 1
//   creature(cart, id)        a fresh creature: full health, every move with all its uses
//   start(cart, mine, foes)   a bout. `mine` keeps its health and uses from the last one
//   turn(cart, bout, pick, chart, roll)   plays one turn and returns its beats, each a line to show and the health after it.
//                             pick is { move: id }, { swap: index } or { strike: true }; the bout itself is updated
//   STRIKE                    what a creature with no uses left can always do, so a bout can't get stuck
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCartridgeRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STRIKE = { name: "Strike", concept: null, power: 4, uses: Infinity };

  function chart(graph) {
    const key = (a, b) => `${a}>${b}`, opposed = new Set(), composed = new Set();
    for (const e of graph.opposition) opposed.add(key(e.source, e.target));
    for (const e of graph.composition) { composed.add(key(e.source, e.target)); composed.add(key(e.target, e.source)); }
    return (attack, defend) => opposed.has(key(attack, defend)) ? 2 : composed.has(key(attack, defend)) ? 0.5 : 1;
  }

  const kind = (cart, one) => cart.creatures[one.id];
  function creature(cart, id) {
    const k = cart.creatures[id];
    return { id, hp: k.hp, uses: Object.fromEntries(k.moves.map((m) => [m, cart.moves[m].uses])) };
  }
  const heal = (cart, party) => party.map((c) => creature(cart, c.id));
  const standing = (side) => side.findIndex((c) => c.hp > 0);
  const start = (cart, mine, foes) => ({ mine, foes: foes.map((id) => creature(cart, id)), at: standing(mine), foe: 0, over: null });
  const usable = (one) => Object.keys(one.uses).filter((m) => one.uses[m] > 0);

  // The foe takes the move the graph makes strongest, three times in four; otherwise any it has left.
  // It chooses before it sees your pick: when you switch, its move was meant for the creature that left.
  function foePick(cart, bout, times, roll) {
    const me = bout.foes[bout.foe], you = kind(cart, bout.mine[bout.at]), moves = usable(me);
    if (!moves.length) return { strike: true };
    if (roll() >= 0.75) return { move: moves[Math.min(moves.length - 1, Math.floor(roll() * moves.length))] };
    const worth = (m) => cart.moves[m].power * times(cart.moves[m].concept, you.concept);
    return { move: moves.reduce((best, m) => (worth(m) > worth(best) ? m : best)) };
  }

  function turn(cart, bout, pick, times, roll = Math.random) {
    const beats = [], say = (text, extra = {}) => beats.push({ text, at: bout.at, foe: bout.foe, mine: bout.mine[bout.at].hp, theirs: bout.foes[bout.foe].hp, ...extra });
    if (bout.over) return beats;
    if (pick.move && !(bout.mine[bout.at].uses[pick.move] > 0)) return beats;   // a spent move costs no turn
    if (pick.swap != null && (pick.swap === bout.at || !(bout.mine[pick.swap]?.hp > 0))) return beats;
    const answer = foePick(cart, bout, times, roll);
    const strike = (mineActs, choice) => {
      const from = mineActs ? bout.mine[bout.at] : bout.foes[bout.foe], to = mineActs ? bout.foes[bout.foe] : bout.mine[bout.at];
      const a = kind(cart, from), d = kind(cart, to), move = choice.strike ? STRIKE : cart.moves[choice.move], n = times(move.concept, d.concept);
      if (!choice.strike) from.uses[choice.move] -= 1;
      say(`${mineActs ? "" : "Foe "}${a.name} uses ${move.name}.`, { acts: mineActs ? "mine" : "foe" });
      to.hp = Math.max(0, to.hp - Math.max(1, Math.round(move.power * n)));
      say(n === 2 ? `It opposes ${d.name}. Double!` : n === 0.5 ? `It works together with ${d.name}. Half.` : `${d.name} takes it.`, { hit: mineActs ? "foe" : "mine" });
      if (to.hp > 0) return true;
      say(`${mineActs ? "Foe " : ""}${d.name} is worn out.`, { falls: mineActs ? "foe" : "mine" });
      const next = standing(mineActs ? bout.foes : bout.mine);
      if (next < 0) { bout.over = mineActs ? "won" : "lost"; return false; }
      if (mineActs) bout.foe = next; else bout.at = next;
      say(mineActs ? `Next comes ${kind(cart, bout.foes[next]).name}.` : `Go, ${kind(cart, bout.mine[next]).name}!`);
      return false;   // the one worn out doesn't act
    };
    if (pick.swap != null) { bout.at = pick.swap; say(`Go, ${kind(cart, bout.mine[bout.at]).name}!`); strike(false, answer); return beats; }
    const mineFirst = kind(cart, bout.mine[bout.at]).speed >= kind(cart, bout.foes[bout.foe]).speed;
    if (strike(mineFirst, mineFirst ? pick : answer)) strike(!mineFirst, mineFirst ? answer : pick);
    return beats;
  }

  return { STRIKE, chart, creature, heal, standing, start, usable, turn };
});
